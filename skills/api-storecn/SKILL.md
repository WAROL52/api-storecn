---
name: api-storecn
description: Utiliser pour ajouter api-storecn à un projet TypeScript — installer le paquet par le registry shadcn, déclarer le contrat d'une API (forme canonique apiProcedure<Entrée, Sortie>), définir des modèles et les assembler dans un store, écrire le client fetch et le mock, lire et écrire avec les endpoints (procédure, vue dérivée, endpoint personnalisé, customize, mutationKey), déclarer les erreurs (.errors, ApiError, safe, isDefinedError), partir d'un contrat oRPC (convertOrpcContractToApiContract, convertOrpcClientToApiClient), brancher React (StoreProvider, useStore, useSignalValue, useQuery et useMutation avec queryOptions et mutationOptions) et écrire les tests. À déclencher quand l'utilisateur parle d'un store typé par un contrat d'API, de contrat, client, store, modèle (defineModel, createStore), endpoint, vue dérivée, mock api-storecn, erreur déclarée ou safe, adaptateur oRPC, StoreProvider, ou veut installer api-storecn. Pas pour contribuer au dépôt.
---

# api-storecn

Un store typé par le contrat de votre API. Vos composants lisent les données sans savoir si elles viennent du réseau ou d'un mock.

api-storecn n'est pas une dépendance npm : la CLI shadcn **copie des fichiers `.ts`** dans votre projet, que vous pouvez lire et modifier.

## Avant d'écrire : lisez les fichiers installés

Ce skill résume l'API ; les fichiers installés dans le projet font foi. Avant d'utiliser un nom :

1. **Lisez les fichiers du cœur présents dans le projet** : `index.ts` (les exportations), `contract.ts`, `endpoint.ts`, `errors.ts`, `state.ts`, `store.ts`, `signals.ts`, plus `react.ts` ou `orpc.ts` si ces items sont installés. Pour un nom qui n'est pas dans les listes ci-dessous, cherchez-le dans ces fichiers avant d'écrire. (`signals.ts` est le moteur vendoré que `state.ts` utilise : ses noms ne font pas partie de l'API à appeler.)
2. **Dérivez le chemin d'import du projet réel.** La disposition documentée pose le cœur **à la racine du projet**, à côté de `package.json` : depuis un fichier de `src/api/`, le cœur s'importe donc avec `../../index.ts`. Dérivez toujours le chemin relatif depuis l'emplacement réel de votre fichier et celui des fichiers installés — jamais de chemin copié sans cette vérification.
3. **Vérifiez par étape.** Après l'installation, puis après le contrat, le client ou le mock et le store : lancez le typecheck du projet (`npx tsc --noEmit` si le projet n'a pas d'autre commande de type). Un nom inventé doit échouer là, pas à l'exécution. Les tests se lancent à la section 8.

## Règle : n'inventez pas d'API

### Ce qui est exporté

Fonctions du cœur (`index.ts`) : `apiProcedure`, `createApiContract`, `createApiClient`, `createApiSlice`, `createApiStore`, `createState`, `queryClientOf`, `safe`, `isDefinedError`, `apiErrorData`, `ApiError`.

Types réexportés par `index.ts`, par fichier d'origine :

- `contract.ts` : `ApiClient`, `ApiContract`, `ApiGroup`, `ApiGroupClient`, `ApiProcedure`, `ApiProcedureBuilder`, `InferInput`, `InferOutput`, `StandardResult`, `StandardSchemaProps`, `StandardSchemaV1`, `StandardTypes`. (`contract.ts` exporte aussi `ProcedureFn`, `StandardIssue` et la fonction `resolveProcedure`, que `index.ts` ne réexporte pas.)
- `endpoint.ts` : `CustomEndpoint`, `DerivedEndpoint`, `Matcher`, `MutationConfig`, `OptimisticHelpers`, `OptimisticOn`, `OptimisticPatch`, `OptimisticTarget`, `ProcedureEndpoint`, `ReadableEndpoint`, `Updater`. (`endpoint.ts` exporte aussi les types `ApiSource`, `CacheMaintenance`, `CallArgs`, `GroupState`, `ItemOf`, `MutationCallbacks`, `MutationSnapshot`, `OptionalInput`, et les fabriques `createCustomEndpoint` / `createDerivedEndpoint` — les formes sous-jacentes au `createEndpoint` du contexte de modèle — que `index.ts` ne réexporte pas.)
- `errors.ts` : `ApiCall`, `ApiErrorData`, `ApiErrorDataOf`, `ApiErrorMap`, `ApiErrorOf`, `DeclaredError`, `NoErrors`, `SafeResult`, `SafeTuple`. (`errors.ts` exporte aussi les types `ApiErrorDataSchema`, `ApiErrorOptions`, `ApiCallMarker`, et les fonctions internes `markDeclared` / `toDefinedError` du marquage des erreurs déclarées, que `index.ts` ne réexporte pas.)
- `state.ts` : `State`.
- `store.ts` : `ApiStore`, `EndpointOf`, `GroupEndpoints`, `ModelContext`, `ModelDefinition`, `OutputsOf`, `StoreModels`, `StoreOf`, `StoreOptions`.

React (`react.ts`, item `api-storecn-react`) : fonctions `createStoreContext`, `StoreProvider`, `useStore`, `useSignalValue` ; types `StoreContext`, `StoreProviderProps`.

oRPC (`orpc.ts`, item `api-storecn-orpc`) : fonctions `convertOrpcContractToApiContract`, `convertOrpcClientToApiClient` ; types `OrpcErrorsOf`, `ApiContractFromOrpc`, `ApiClientFromOrpc`.

Le contexte de la fabrique d'un modèle (argument de la fonction passée à `defineModel`) n'est pas un import : ce sont des propriétés, `api`, `createState`, `createEndpoint`, `createTempId`.

### À ne jamais faire

- **Jamais `from "api-storecn"`** : ce n'est pas un paquet npm. Importez les fichiers installés par un chemin relatif dérivé du projet réel (voir « Avant d'écrire »).
- **Jamais un chemin d'import copié sans vérification** (`../../index.ts` n'est juste que pour la disposition et l'emplacement ci-dessus).
- **Jamais inventer un nom** : pas de méthode de repli sur les endpoints (`safe()` est une fonction du cœur, pas un membre d'endpoint), pas de `.input` / `.output` / `.errors` sur un client ou un endpoint (ce sont des méthodes du builder renvoyé par `apiProcedure`, section 2 et 6), pas d'option TanStack inventée — passez le résultat de `queryOptions()` / `mutationOptions()` tel quel à `useQuery` / `useMutation`.
- **Jamais une procédure au contrat sans la même fonction dans le client réel et dans le mock** : `tsc` rejette l'oubli, et le mock lève une erreur à la création.
- **Jamais modifier un tableau ou un objet renvoyé par `getCached()` ou par le mock** : ce sont des copies à traiter comme un cache partagé ; le mock renvoie des clones.
- **Jamais `setData`, `mutate` ou `fetch` sur une vue dérivée** : une vue dérivée ne sait que lire (`call`, `getCached`, `queryOptions`) ; écrivez sur la procédure parente (tableau de la section 5).
- **Jamais recréer le store dans un composant** : chaque store a son cache, ses états et ses ids provisoires — créez-le une fois, hors des composants (section 7 pour React, section 3 pour le cœur).
- **Jamais `useStore<T>()` avec `createStoreContext`** : le hook renvoyé par la fabrique est déjà typé par le store. Le générique ne sert qu'au `useStore` autonome de `react.ts`, hors fabrique.

## 1. Installer

Prérequis : Node.js 22.18 ou plus, un projet TypeScript dont le `tsconfig.json` accepte les fichiers installés (`allowImportingTsExtensions` pour les imports finissant par `.ts`, `lib` avec `ESNext.Disposable` pour `signals.ts`), et un `components.json` dont la disposition pose les fichiers à la racine (voir le [guide d'installation](https://warol52.github.io/api-storecn/guide/install)). React et `@tanstack/react-query` ne servent que pour les hooks.

```bash
npx shadcn@latest add WAROL52/api-storecn/api-storecn --yes
```

Pour les hooks React ou pour partir d'un contrat oRPC, ajoutez les items correspondants :

```bash
npx shadcn@latest add WAROL52/api-storecn/api-storecn-react --yes
npx shadcn@latest add WAROL52/api-storecn/api-storecn-orpc --yes
```

Les fichiers du cœur (`contract.ts`, `endpoint.ts`, `errors.ts`, `state.ts`, `store.ts`, `index.ts`, `signals.ts`) arrivent **à la racine du projet**, à côté de `package.json`, même si le projet a un dossier `src/`. Si la forme `owner/repo/item` échoue, signalez-le à l'utilisateur au lieu de deviner une autre commande.

Vérifiez : relisez les fichiers installés et lancez `npx tsc --noEmit`, qui ne doit rien signaler.

## 2. Déclarer le contrat

La **forme canonique** enseignée dans ce skill est celle-ci : `apiProcedure<Entrée, Sortie>()` pour chaque procédure, assemblées par `createApiContract`. Les formes à schémas — `.input(schema)`, `.output(schema)` avec Zod ou un autre schéma Standard Schema — existent, mais elles sont documentées en [référence du contrat](https://warol52.github.io/api-storecn/reference/contract) : ne les mélangez pas à la forme canonique sans raison. En revanche, `.errors({...})` se chaîne sur la forme canonique pour déclarer les erreurs d'une procédure (section 6).

Le contrat décrit l'API une seule fois. Chaque appel est une **procédure** typée par son entrée et sa sortie ; `undefined` veut dire « pas d'entrée ». Nommez les procédures par un verbe anglais (`getAll`, `create`, `toggle`, `delete`).

```ts [src/api/contract.ts]
import { apiProcedure, createApiContract } from "../../index.ts"

export interface Todo {
  id: number
  text: string
  done: boolean
}

export const contract = createApiContract({
  todo: {
    getAll: apiProcedure<undefined, Todo[]>(),
    create: apiProcedure<{ text: string }, Todo>(),
    toggle: apiProcedure<{ id: number }, Todo>(),
  },
})
```

Un `todo` est un **groupe** : un ensemble de procédures rangées sous un nom. Chaque procédure ajoutée ici doit exister dans le mock et dans le client réel (section 4). Puis lancez le typecheck.

## 3. Définir les modèles et les assembler

Un **modèle** décrit ce que le store expose pour un groupe. On le définit une fois, sans client, avec `defineModel`. Le store le lie au client à sa création.

```ts [src/api/store.ts]
import type { ApiClient } from "../../index.ts"
import { createApiStore } from "../../index.ts"
import { contract } from "./contract.ts"

export const apiStore = createApiStore(contract)

// Un modèle par groupe : la fabrique reçoit le contexte et renvoie ce que lisent les composants.
export const todoModel = apiStore.defineModel(
  "todo",
  ({ api, createState, createEndpoint, createTempId }) => ({
    ...api,
    filter: createState<"all" | "open">("all"),
    // Vue dérivée : filtre le cache de getAll, sans appel réseau de plus.
    openTodos: createEndpoint(api.getAll, {
      select: (todos) => todos.filter((todo) => !todo.done),
    }),
    // Écriture optimiste : la ligne apparaît tout de suite, avec un id provisoire.
    create: api.create.customize({
      optimistic: (on) => [
        on.getAll.append(({ text }) => ({ id: createTempId(), text, done: false })),
      ],
    }),
  }),
)

// Assemblage : une clé par groupe, la valeur est le modèle de ce groupe.
export function createTodoStore(client: ApiClient<typeof contract>) {
  return apiStore.createStore(client, { todo: todoModel })
}

export type TodoStore = ReturnType<typeof createTodoStore>
```

Créez le store **une fois**, hors des composants. Dans React, `createStoreContext(store)` renvoie `StoreProvider` et `useStore`, typés par le store : `useStore()` n'a pas de générique à écrire (section 7).

Règles à retenir :

- `defineModel(groupe, fabrique)` : le groupe doit exister dans le contrat, sinon erreur.
- La fabrique tourne **une fois par store**, pas à `defineModel` : n'y mettez ni appel réseau ni timer.
- `createEndpoint(parent, { select })` : vue dérivée, en lecture seule. `createEndpoint("nom", fn)` : endpoint personnalisé, dont le résultat va dans le cache.
- `createStore(client, { groupe: modele })` : la clé doit correspondre au groupe du modèle. Un store peut ne prendre que certains groupes ; le client couvre toujours tout le contrat.
- Un même modèle peut servir à plusieurs stores : chaque store a son cache, ses états et ses ids provisoires.
- Un `QueryClient` partagé est un choix explicite : passez `{ queryClient }` en troisième argument. Sans lui, chaque store en crée un neuf.

Pour assembler plusieurs groupes, ajoutez-les au contrat, au mock et au client, puis passez chaque modèle sous sa clé :

```ts
export const userModel = apiStore.defineModel("user", ({ api }) => ({ ...api }))

export function createAppStore(client: ApiClient<typeof contract>) {
  return apiStore.createStore(client, { todo: todoModel, user: userModel })
}
```

## 4. Écrire le client réel et le mock

Le **client** est le seul endroit où le réseau est utilisé. `createApiClient` exige une fonction pour chaque procédure du contrat : un oubli est signalé par TypeScript, et lève une erreur à la création. Le client réel d'abord — `fetch` à l'intérieur de chaque fonction, et une erreur levée si `response.ok` est faux, pour ne jamais mettre en cache le corps d'une erreur :

```ts [src/api/client.ts]
import { createApiClient } from "../../index.ts"
import { contract, type Todo } from "./contract.ts"

const baseUrl = "https://my-api.example.com"

// Throws on an HTTP error, so an error body is never cached as data.
async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`HTTP ${response.status} on ${response.url}`)
  return (await response.json()) as T
}

export function createClient() {
  return createApiClient(contract, () => ({
    todo: {
      getAll: async () => readJson<Todo[]>(await fetch(`${baseUrl}/todo`)),
      create: async ({ text }) =>
        readJson<Todo>(
          await fetch(`${baseUrl}/todo`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
          }),
        ),
      toggle: async ({ id }) =>
        readJson<Todo>(await fetch(`${baseUrl}/todo/${id}/toggle`, { method: "POST" })),
    },
  }))
}
```

Le mock a exactement la même forme, en mémoire. Il renvoie des **clones** : ni l'appelant ni le store ne doivent pouvoir modifier son tableau interne.

```ts [src/api/mock.ts]
import { createApiClient } from "../../index.ts"
import { contract, type Todo } from "./contract.ts"

export function createMock(initial: readonly Todo[] = []) {
  // A copy: the mock must not share its data with the caller.
  const todos: Todo[] = structuredClone([...initial])
  let nextId = todos.reduce((max, todo) => Math.max(max, todo.id), 0) + 1

  return createApiClient(contract, () => ({
    todo: {
      getAll: async () => structuredClone(todos),
      create: async ({ text }) => {
        const todo: Todo = { id: nextId, text, done: false }
        nextId += 1
        todos.push(todo)
        return { ...todo }
      },
      toggle: async ({ id }) => {
        const todo = todos.find((item) => item.id === id)
        if (todo === undefined) throw new Error(`todo ${id} not found`)
        todo.done = !todo.done
        return { ...todo }
      },
    },
  }))
}
```

Une procédure absente du mock lève, à la création, l'erreur `api-storecn: procedure "todo.toggle" is missing from the client`. Puis lancez le typecheck.

## 5. Lire et écrire

Toutes les procédures exposent les mêmes méthodes sur le store, qu'elles lisent ou écrivent : le choix se fait à l'appel. Les vues dérivées et les endpoints personnalisés n'exposent qu'un sous-ensemble.

| Méthode | Procédure (`ProcedureEndpoint`) | Vue dérivée (`DerivedEndpoint`) | Personnalisé (`CustomEndpoint`) |
| --- | --- | --- | --- |
| `call(...)` | oui, cache d'abord | oui, via le parent | oui, exécute toujours `fn` |
| `fetch(...)` | oui, réseau forcé | — | — |
| `mutate(...)` | oui, optimiste puis invalidation | — | — |
| `getCached(...)` | oui | oui | oui |
| `setData(...)` | oui | — | oui |
| `invalidate(...)` | oui | — | oui |
| `cancel(...)` | oui | — | oui |
| `queryKey(input)` | oui | — (celle du parent, via `queryOptions`) | — |
| `queryOptions(...)` | oui | oui, avec `select` | — |
| `mutationKey()` | oui | — | — |
| `mutationOptions(...)` | oui | — | — |
| `customize(...)` | oui | — | — |

```ts
await store.todo.create.mutate({ input: { text: "Buy bread" } })
const todos = await store.todo.getAll.fetch() // fetch, not call, after a write
```

Ne modifiez jamais le tableau renvoyé par `getCached()` : c'est celui du cache. Passez par `mutate` ou `setData` avec un nouveau tableau. Une vue dérivée (`openTodos`) n'a ni `mutate` ni `setData` : écrivez sur la procédure parente (`toggle`).

## 6. Erreurs déclarées : `.errors`, `safe`, `isDefinedError`

Une procédure déclare ses erreurs en chaînant `.errors({...})` sur la forme canonique. Chaque clé est un code ; `data` décrit les données de l'erreur — un schéma Standard Schema, ou le marqueur typé `apiErrorData<T>()` sans schéma. Les formes à schémas `.input(...)` / `.output(...)` restent en [référence](https://warol52.github.io/api-storecn/reference/contract) ; ici, les types viennent des paramètres.

```ts [src/api/declared-errors.ts]
import {
  ApiError,
  apiErrorData,
  apiProcedure,
  createApiClient,
  createApiContract,
  isDefinedError,
  safe,
} from "../../index.ts"
import type { Todo } from "./contract.ts"

const errorContract = createApiContract({
  todo: {
    create: apiProcedure<{ text: string }, Todo>().errors({
      RATE_LIMITED: { data: apiErrorData<{ retryAfter: number }>() },
    }),
  },
})

const failingClient = createApiClient(errorContract, () => ({
  todo: {
    create: async () => {
      throw new ApiError("RATE_LIMITED", { data: { retryAfter: 60 } })
    },
  },
}))

// The declared error arrives typed: its code and its data are known.
export async function retryDelay(): Promise<number | null> {
  const result = await safe(failingClient.todo.create({ text: "Acheter du pain" }))
  if (result.isDefined && isDefinedError(result.error) && result.error.code === "RATE_LIMITED") {
    return result.error.data.retryAfter
  }
  return null
}
```

- `safe(appel)` ne lève jamais : il renvoie `[error, data, isDefined]` et `{ error, data, isDefined}`. En cas de succès, `error` vaut `null`. Sur le store, la même forme s'applique : `safe(store.todo.create.mutate({ input }))`.
- `result.isDefined` vrai resserre le type : `error` est l'erreur déclarée, `error.data` est typé par le schéma ou le marqueur de `.errors`.
- `isDefinedError(error)` est vrai seulement pour une `ApiError` marquée déclarée — son code figure dans `.errors` de la procédure — et il resserre une erreur déjà typée (comme la branche `isDefined` de `safe` ci-dessus) en erreur déclarée, sans changer les données connues. Sur une valeur inconnue, il ne répond que vrai ou faux : les codes et les données typés viennent de la déclaration `.errors` et du resserrement de `safe`.
- Dans un mock, levez l'erreur déclarée vous-même avec `new ApiError(code, { data })`, comme ci-dessus : le compilateur ne vérifie pas que le code est déclaré, couvrez-le par un test.
- Le schéma de `data` sert au type, il ne valide rien à l'exécution : ne mettez pas d'information sensible dans `data`.

## 7. React : `useQuery`, `useMutation`, `useSignalValue`

La forme canonique : créez le store une fois, passez-le à `createStoreContext`, et lisez-le avec le `useStore` renvoyé — sans générique.

```ts [src/app/store-context.ts]
import { createStoreContext } from "../../react.ts"
import { createClient } from "../api/client.ts"
import { createTodoStore } from "../api/store.ts"

// Created once. The store type is inferred: no generic to write.
export const { StoreProvider, useStore } = createStoreContext(createTodoStore(createClient()))
```

- `useQuery(endpoint.queryOptions())` lit avec la clé de cache du store — la même que `call()` / `fetch()`, aucun appel réseau de plus si la valeur est en cache.
- `useMutation(endpoint.mutationOptions(callbacks))` écrit ; après l'écriture, le store marque les listes du groupe comme périmées et les composants se mettent à jour.
- `useSignalValue(state)` lit un état local du modèle (`createState`) et relance le rendu quand il change.

```tsx [src/app/todo-list.tsx]
import { useQuery } from "@tanstack/react-query"
import { useSignalValue } from "../../react.ts"
import { useStore } from "./store-context.ts"

export function TodoList() {
  const store = useStore()
  const { data: todos, isPending } = useQuery(store.todo.getAll.queryOptions())
  const { data: openTodos } = useQuery(store.todo.openTodos.queryOptions())
  const filter = useSignalValue(store.todo.filter)

  if (isPending) return <p>Loading...</p>

  const visible = filter === "open" ? openTodos : todos
  return (
    <section>
      <button onClick={() => store.todo.filter.set(filter === "all" ? "open" : "all")}>
        Filter: {filter}
      </button>
      <ul>
        {visible?.map((todo) => (
          <li key={todo.id}>{todo.text}</li>
        ))}
      </ul>
    </section>
  )
}
```

```tsx [src/app/add-todo.tsx]
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useStore } from "./store-context.ts"

export function AddTodo() {
  const store = useStore()
  const [text, setText] = useState("")
  const create = useMutation(store.todo.create.mutationOptions({ onSuccess: () => setText("") }))

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        create.mutate({ text })
      }}
    >
      <input value={text} onChange={(event) => setText(event.target.value)} />
      <button disabled={create.isPending}>Add</button>
      {create.isError && <p>The todo was not saved.</p>}
    </form>
  )
}
```

`StoreProvider` (sans prop) fournit le store passé à `createStoreContext` ; la prop `store` le remplace, pour les tests. Le `StoreProvider` et le `useStore` autonomes de `react.ts` existent aussi — `useStore<T>()` y prend le type en générique — mais la forme enseignée ici est celle de la fabrique. Détails : [guide React](https://warol52.github.io/api-storecn/guide/react).

## 8. Tester

Node fournit son lanceur de tests : rien à installer. Ajoutez au `package.json` :

```json
{ "scripts": { "test": "node --test \"src/**/*.test.ts\"" } }
```

```ts [src/api/todo.test.ts]
import assert from "node:assert/strict"
import { test } from "node:test"
import { createMock } from "./mock.ts"
import { createTodoStore } from "./store.ts"

test("a created todo appears in the list", async () => {
  const store = createTodoStore(createMock())

  await store.todo.create.mutate({ input: { text: "Buy bread" } })
  const todos = await store.todo.getAll.fetch()

  assert.equal(todos.length, 1)
  assert.equal(todos[0]?.text, "Buy bread")
})
```

Lancez `pnpm test` (ou la commande `test` de votre gestionnaire). Chaque test crée son propre store et son propre mock, et ne touche pas le réseau. Avant ce test, relancez aussi le typecheck : un nom inventé dans les sections précédentes doit déjà y avoir échoué.

## 9. Bonnes méthodes

- **Un store par application** côté navigateur, créé une fois hors des composants : deux stores ne partagent rien. Côté serveur, un store — et un `QueryClient` — **par requête** : voir [SSR](https://warol52.github.io/api-storecn/guide/ssr).
- **`call()` pour lire, `fetch()` après une écriture** : `call()` peut rendre une valeur périmée juste après un `mutate`.
- **Ne jamais modifier le tableau de `getCached()`** : `setData(undefined, (old) => (old === undefined ? [todo] : [...old, todo]))`.
- **Filtrer avec une vue dérivée**, pas avec un second appel réseau.
- **Écriture optimiste** avec `customize({ optimistic })` : la restauration est automatique si l'écriture échoue et qu'aucune autre n'est en cours.
- **Erreurs là où on peut agir** : `mutate` rejette ; `safe` convertit en valeur. C'est l'appelant qui décide de ce que voit l'utilisateur — et une erreur déclarée y arrive typée (section 6).
- **Valider sur le serveur** : le paquet ne valide rien à l'exécution. Avec oRPC, c'est le schéma du serveur qui refuse une entrée invalide.
- **Mock et client sur le même contrat**, et un store neuf par test.
- **Plugin TanStack Query** (persistance, etc.) : le brancher sur le `QueryClient` du store (`createStore(client, models, { queryClient })`), à la même version que `@tanstack/query-core`. Voir [Ajouter un plugin](https://warol52.github.io/api-storecn/guide/plugins).

Détails et exemples : [Modèles](https://warol52.github.io/api-storecn/guide/models), [Bonnes méthodes](https://warol52.github.io/api-storecn/guide/best-practices) et [React](https://warol52.github.io/api-storecn/guide/react).

## Pièges fréquents

Messages complets, préfixe compris — ce sont les chaînes levées par le paquet :

- `api-storecn: procedure "todo.x" is missing from the client` : ajoutez la procédure au mock et au client.
- `api-storecn: group "x" does not exist in the contract` : le nom passé à `defineModel` n'est pas un groupe du contrat.
- `api-storecn: key "todo" holds the model of group "user"` : la clé de `createStore` ne correspond pas au groupe du modèle.
- `api-storecn: "x" is already a procedure of group "todo"` ou `api-storecn: endpoint "x" is defined twice in "todo"` : renommez l'endpoint personnalisé.
- `api-storecn: createEndpoint expects (name, fn) or (view, { select })` : deux seules formes — `createEndpoint("nom", fn)` pour un endpoint personnalisé, `createEndpoint(parent, { select })` pour une vue dérivée.
- `api-storecn: useStore must be called under StoreProvider` : le composant n'est pas rendu sous le `StoreProvider` créé par `createStoreContext` (item `api-storecn-react`).
- Cannot find module `api-storecn` : ce n'est pas un paquet npm — importez les fichiers installés par un chemin relatif dérivé du projet réel.
- Vue dérivée sans `mutate` / `setData` (erreur de type) : une vue dérivée ne lit que ; écrivez sur la procédure parente.
- Une valeur périmée après une écriture : utilisez `fetch()`, pas `call()`.
- Un test React en `.tsx` : `node --test` ne lit pas le JSX. Utilisez un lanceur qui le compile.

Référence complète : https://warol52.github.io/api-storecn/ (guide pas à pas, guides React, Vanilla, SSR et bonnes méthodes, [modèles](https://warol52.github.io/api-storecn/guide/models), [référence du modèle](https://warol52.github.io/api-storecn/reference/model), [vue dérivée](https://warol52.github.io/api-storecn/reference/derived-view), [erreurs](https://warol52.github.io/api-storecn/reference/errors), [adaptateur oRPC](https://warol52.github.io/api-storecn/reference/orpc-adapter), glossaire).
