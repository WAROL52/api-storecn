# Rendu côté serveur (SSR) avec TanStack Query

Cette page suit la [documentation officielle TanStack Query sur le SSR avancé](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr). Elle s'applique au cœur (`@tanstack/query-core`, en vanilla) et à `@tanstack/react-query`. Les exemples titrés sont compilés par `pnpm run docs:check`.

Règle de base : sur le serveur, le cache ne sert qu'à une requête. Dans le navigateur, il vit aussi longtemps que la page.

## 1. Un QueryClient par requête côté serveur, un singleton côté navigateur

Sur le serveur, un `QueryClient` global partage ses données entre tous les utilisateurs. Créez-le donc dans une fonction, puis gardez une seule instance uniquement dans le navigateur.

```ts [src/ssr/query-client.ts]
import { environmentManager, QueryClient } from "@tanstack/query-core"

// A new cache for each server request, so no data is shared between users.
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 60 * 1000 } },
  })
}

let browserQueryClient: QueryClient | undefined

// The browser keeps one shared cache. The server always gets a new one.
export function getQueryClient(): QueryClient {
  if (environmentManager.isServer()) return makeQueryClient()
  browserQueryClient ??= makeQueryClient()
  return browserQueryClient
}
```

Raison : un `new QueryClient()` au niveau du module est partagé par toutes les requêtes du serveur.

## 2. Un staleTime supérieur à 0

Avec `staleTime: 0` (la valeur par défaut), le navigateur refait la requête dès qu'il monte le composant, même si le serveur vient de fournir la donnée. `staleTime: 60 * 1000` évite ce second appel pendant une minute.

Dans l'exemple ci-dessus, la valeur est fixée dans `makeQueryClient`.

## 3. Préparer sur le serveur, puis dehydrate

Sur le serveur, `prefetchQuery` charge la donnée dans un cache neuf. `dehydrate` sérialise ce cache pour l'envoyer au navigateur. Une requête en erreur n'est pas envoyée : le navigateur la refera.

```ts [src/ssr/prefetch.ts]
import { dehydrate } from "@tanstack/query-core"
import { makeQueryClient } from "./query-client.ts"

export interface Todo {
  id: number
  text: string
  done: boolean
}

export const todosKey = ["todos"] as const

export async function fetchTodos(): Promise<Todo[]> {
  const response = await fetch("https://api.example.com/todos")
  return (await response.json()) as Todo[]
}

// Server: prefetch, then dehydrate. prefetchQuery never throws: a failed query is simply not sent.
export async function renderTodosState() {
  const queryClient = makeQueryClient()
  await queryClient.prefetchQuery({ queryKey: todosKey, queryFn: fetchTodos })
  return dehydrate(queryClient)
}
```

Dans le navigateur, `hydrate` remet cet état dans le cache partagé avant toute lecture.

```ts [src/ssr/browser.ts]
import { type DehydratedState, hydrate } from "@tanstack/query-core"
import { getQueryClient } from "./query-client.ts"

// Browser: put the server state into the shared cache before any read.
export function restoreState(state: DehydratedState) {
  const queryClient = getQueryClient()
  hydrate(queryClient, state)
  return queryClient
}
```

## 4. En React : HydrationBoundary

Avec React, `HydrationBoundary` fait le `hydrate` au rendu. Le composant lit la donnée avec la même clé que le préchargement : aucune requête de plus n'est envoyée.

```tsx [src/ssr/app.tsx]
import { type DehydratedState, HydrationBoundary, QueryClientProvider, useQuery } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { getQueryClient } from "./query-client.ts"
import { fetchTodos, renderTodosState, todosKey } from "./prefetch.ts"

interface ProvidersProps {
  state: DehydratedState
  children: ReactNode
}

// Client: one provider for the app. HydrationBoundary loads the server state.
export function Providers({ state, children }: ProvidersProps) {
  const queryClient = getQueryClient()
  return (
    <QueryClientProvider client={queryClient}>
      <HydrationBoundary state={state}>{children}</HydrationBoundary>
    </QueryClientProvider>
  )
}

// Client: same key as the prefetch, so no second request is sent.
export function TodoList() {
  const { data } = useQuery({ queryKey: todosKey, queryFn: fetchTodos })
  return (
    <ul>
      {data?.map((todo) => (
        <li key={todo.id}>{todo.text}</li>
      ))}
    </ul>
  )
}

// Server: prefetch, then render the client tree with the dehydrated state.
export async function TodosPage() {
  const state = await renderTodosState()
  return (
    <Providers state={state}>
      <TodoList />
    </Providers>
  )
}
```

Un `HydrationBoundary` peut être imbriqué : chaque niveau reçoit son propre état. Évitez d'attendre les préchargements les uns après les autres : lancez-les en parallèle, sinon le serveur attend en série.

## 5. Précharger sans await (TanStack Query 5.40 et plus)

Attendre tous les préchargements retarde la réponse. Depuis la version 5.40, `dehydrate` peut envoyer une requête encore en cours (`pending`) : le navigateur reçoit le résultat quand il arrive, en flux. Le composant client doit alors lire avec `useSuspenseQuery`.

```ts [src/ssr/streamed.ts]
import { defaultShouldDehydrateQuery, dehydrate } from "@tanstack/query-core"
import { makeQueryClient } from "./query-client.ts"
import { fetchTodos, todosKey } from "./prefetch.ts"

// Server: start the prefetch without await. The pending query is sent now,
// and the browser receives its result when the server finishes.
export function renderStreamedTodosState() {
  const queryClient = makeQueryClient()
  void queryClient.prefetchQuery({ queryKey: todosKey, queryFn: fetchTodos })
  return dehydrate(queryClient, {
    shouldDehydrateQuery: (query) =>
      defaultShouldDehydrateQuery(query) || query.state.status === "pending",
  })
}
```

Sans `await`, une erreur du préchargement n'est pas attendue par le serveur. Gardez le `prefetchQuery` en place pour qu'il ne soit pas perdu, et laissez le composant client afficher l'erreur.

## 6. Server Components et app router

Dans l'app router de Next.js, un Server Component s'exécute toujours sur le serveur. Pour partager un seul `QueryClient` par requête entre plusieurs composants serveur, enveloppez la fabrique avec `cache` de React. Le cache React est vidé à chaque requête.

```ts
import { cache } from "react"
import { makeQueryClient } from "./query-client.ts"

export const getQueryClient = cache(makeQueryClient)
```

Ne rendez pas les résultats de `prefetchQuery` directement dans les Server Components : ils se désynchronisent des revalidations du client. Le Server Component sert seulement à précharger et à dehydrate.

## 7. Types qui ne sont pas du JSON

Une date, une `Map` ou une `Error` ne passent pas en JSON. Utilisez les options `serializeData` (côté serveur) et `deserializeData` (côté navigateur) pour les convertir.

```ts
const state = dehydrate(queryClient, { serializeData: (data) => toWire(data) })
hydrate(queryClient, state, { deserializeData: (data) => fromWire(data) })
```

## 8. Persistance

Un adaptateur de persistance (par exemple `persistQueryClient`) enregistre le cache dans le stockage du navigateur.

- Ne persistez jamais une promesse : un `pending` ne se restaure pas.
- Ne persistez que les requêtes réussies, avec `dehydrateOptions: { shouldDehydrateQuery: defaultShouldDehydrateQuery }`.

## 9. Ne pas utiliser les Server Actions comme queryFn

Les Server Actions de Next.js s'exécutent l'une après l'autre. Les utiliser comme `queryFn` crée une file d'attente. Gardez-les pour les écritures (`mutate`), et lisez avec une vraie fonction de requête.

## 10. Avec api-storecn

Le store possède le cache. Côté serveur, créez un store par requête : ainsi, son cache l'est aussi. Côté navigateur, gardez un seul store, comme dans les [bonnes méthodes](/guide/best-practices).

```ts
// Server: one store per request, so its cache is per request too.
const store = apiStore.createStore(client, { todo: todoModel }, { queryClient: makeQueryClient() })
```

## Usages principaux

- Serveur : `makeQueryClient()` par requête, `prefetchQuery`, puis `dehydrate`.
- Navigateur (vanilla) : `getQueryClient()`, puis `hydrate`.
- Navigateur (React) : `HydrationBoundary` avec le même `queryKey` que le préchargement.
- Préchargement lent : sans `await`, avec `shouldDehydrateQuery` qui garde les `pending`.

## Pour aller plus loin

- Le [guide de persistance](/guide/plugins), pour garder le cache entre deux visites.
- Le guide [React](/guide/react) et le guide [Vanilla](/guide/vanilla).
