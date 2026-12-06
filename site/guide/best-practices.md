# Bonnes méthodes

Chaque règle tient en une phrase, un exemple court, et une raison. Les exemples titrés sont compilés par `pnpm run docs:check`, et leurs tests (`*.test.ts`) sont exécutés par le même script. Les exemples sans titre sont des contre-exemples ou des fragments, non vérifiés.

## 1. Séparer les rôles des fichiers

Le réseau doit n'être utilisé qu'à un seul endroit. Les tests et les mocks restent alors hors réseau.

```text
src/
  api/
    contract.ts    # the shape of the API, written once
    client.ts      # real network calls: the only place that uses fetch
    mock.ts        # in-memory client, same contract
    store.ts       # models and createTodoStore
    todo.test.ts   # tests against the mock
  app/             # components or pages: they only import the store
```

Raison : un composant qui ne voit que le store ne dépend ni de l'URL, ni du format de réponse.

## 2. Déclarer le contrat une seule fois, et en tirer les types

Ne recopiez jamais un type à la main : il finit par diverger de l'API. On le lit dans le client, qui est typé par le contrat.

```ts [src/practices/derive-types.ts]
import type { ApiClient } from "../../index.ts"
import type { contract } from "../api/contract.ts"

// One todo, read from the client's type: nothing is written twice.
export type Todo = Awaited<ReturnType<ApiClient<typeof contract>["todo"]["getAll"]>>[number]
```

Raison : si le contrat change, TypeScript signale chaque endroit qui doit suivre.

## 3. Nommer les procédures par des verbes anglais

Le nom d'une procédure est le chemin de l'appel dans le code. Un verbe dit l'action, et reste le même partout.

```ts
// Bad: a noun, and a French word in the middle of English code.
todos: apiProcedure<undefined, Todo[]>(),
ajouter: apiProcedure<{ text: string }, Todo>(),

// Good: a verb in English, the same in the contract, the client and the mock.
todo: {
  getAll: apiProcedure<undefined, Todo[]>(),
  create: apiProcedure<{ text: string }, Todo>(),
},
```

Raison : un verbe anglais s'aligne sur l'usage du code, et un nom sans verbe ne dit pas si l'appel lit ou écrit.

## 4. Choisir la bonne méthode d'appel

- `call()` pour lire ce qui peut venir du cache.
- `fetch()` pour lire le serveur quand il faut la donnée fraîche, par exemple après une écriture.
- `mutate({ input })` pour toute écriture.

```ts
// Bad: a read after a write may return the old list.
await store.todo.create.mutate({ input: { text } })
const todos = await store.todo.getAll.call()

// Good: fetch() asks the server, then updates the cache.
await store.todo.create.mutate({ input: { text } })
const fresh = await store.todo.getAll.fetch()
```

Raison : `call()` lit le cache d'abord, et le cache peut être périmé juste après une écriture.

## 5. Ne jamais muter le cache directement

`getCached()` rend le tableau que le cache garde. Le modifier sur place change la donnée de tous les lecteurs, sans rien prévenir.

```ts
// Bad: changes the array held by the cache, without a new reference.
store.todo.getAll.getCached()?.push(todo)

// Good: write a new array with setData, or go through mutate.
store.todo.getAll.setData(undefined, (old) => (old === undefined ? [todo] : [...old, todo]))
```

Raison : une modification sur place ne prévient personne. Les abonnés du cache ne sont pas notifiés, et la liste affichée reste fausse.

Un exemple titré montre la version correcte :

```ts [src/practices/cache.ts]
import type { TodoStore } from "../api/store.ts"
import type { Todo } from "./derive-types.ts"

// Good: the list is replaced by a new array, so every reader sees the change.
export function addToCache(store: TodoStore, todo: Todo): void {
  store.todo.getAll.setData(undefined, (old) => (old === undefined ? [todo] : [...old, todo]))
}
```

## 6. Filtrer avec une vue dérivée, pas avec un nouvel appel

Une liste filtrée se calcule à partir du cache du parent. Chaque composant qui en a besoin lit la même clé.

```ts
// Bad: each component fetches the list and filters it on its own.
const todos = (await store.todo.getAll.fetch()).filter((todo) => !todo.done)

// Good: the derived view shares the cache key of getAll.
const { data } = useQuery(store.todo.openTodos.queryOptions())
```

Raison : une vue dérivée ne fait aucun appel réseau de plus. Voir la [référence](/reference/derived-view).

## 7. Mettre à jour l'interface avant le serveur, avec les mises à jour optimistes

Une écriture lente fait attendre l'utilisateur. Une mise à jour optimiste change le cache tout de suite, puis le serveur confirme.

```ts [src/practices/optimistic.ts]
import { createApiStore } from "../../index.ts"
import { contract } from "../api/contract.ts"

const apiStore = createApiStore(contract)

export const todoModel = apiStore.defineModel("todo", ({ api, createTempId }) => ({
  ...api,
  // The new row appears at once, with a temporary negative id.
  create: api.create.customize({
    optimistic: (on) => [
      on.getAll.append(({ text }) => ({ id: createTempId(), text, done: false })),
    ],
  }),
  // The row disappears at once. It is restored if the server refuses the delete.
  delete: api.delete.customize({
    optimistic: (on, { selector }) => [on.getAll.remove(selector.matchKey("id"))],
  }),
}))
```

Raison : la restauration est automatique si l'écriture échoue et qu'aucune autre n'est en cours.

## 8. Gérer les erreurs là où on peut agir

Le client lève une erreur si le serveur répond mal, et le store ne l'avale pas. L'appelant décide de ce que voit l'utilisateur.

```ts [src/practices/errors.ts]
import type { TodoStore } from "../api/store.ts"

// A failed write rejects: the caller decides what the user sees.
export async function tryCreate(store: TodoStore, text: string): Promise<boolean> {
  try {
    await store.todo.create.mutate({ input: { text } })
    return true
  } catch (error) {
    console.error("create failed:", error)
    return false
  }
}
```

Raison : seul l'appelant sait s'il faut afficher un message, réessayer, ou revenir en arrière.

## 9. Un store par application, créé hors des composants

Chaque store possède son cache. Le créer au mauvais endroit efface ce cache.

```ts
// Bad: a new store and a new cache on every render.
function TodoList() {
  const store = createTodoStore(createClient())
  // ...
}

// Good: created once, at the top of the application.
const store = createTodoStore(createClient())
```

Raison : deux stores ne partagent rien, donc deux écrans qui devraient voir la même liste verraient deux listes.

Exception : sur le serveur, créez un store par requête, pour que son cache ne serve qu'à elle. Voir le [rendu côté serveur](/guide/ssr).

## 10. Chaque test a son propre mock et son propre store

Un cache partagé entre deux tests fait dépendre le résultat de l'ordre d'exécution.

```ts [src/practices/isolated.test.ts]
import assert from "node:assert/strict"
import { test } from "node:test"
import { createMock } from "../api/mock.ts"
import { createTodoStore } from "../api/store.ts"

// Each test builds its own mock and store: no cache or data is shared between them.
test("a new store starts with an empty cache", () => {
  const store = createTodoStore(createMock())
  assert.equal(store.todo.getAll.getCached(), undefined)
})

test("a write in one test does not reach another", async () => {
  const store = createTodoStore(createMock())
  await store.todo.create.mutate({ input: { text: "Buy bread" } })
  const todos = await store.todo.getAll.fetch()
  assert.equal(todos.length, 1)
})
```

Raison : les tests passent dans n'importe quel ordre, et un échec pointe vers un seul test.

## 11. Garder le mock sur le même contrat que le client

Un mock qui oublie une procédure doit échouer tout de suite, pas pendant un test.

```ts
// Throws at creation: "todo.delete" is missing from the client.
createApiClient(contract, () => ({
  todo: {
    getAll: async () => [],
    create: async ({ text }) => ({ id: 1, text, done: false }),
    toggle: async ({ id }) => ({ id, text: "", done: true }),
  },
}))
```

Raison : `createApiClient` vérifie chaque procédure du contrat, et TypeScript signale la même omission.

## 12. Valider sur le serveur, pas seulement dans les types

Les types n'existent qu'à la compilation. Le paquet ne valide rien à l'exécution.

Avec oRPC, c'est le schéma Zod du serveur qui refuse une entrée invalide. L'erreur remonte ensuite jusqu'à `mutate`, comme n'importe quelle erreur (voir [l'adaptateur oRPC](/reference/orpc-adapter)).

Raison : une donnée qui arrive du réseau n'a pas été vérifiée par le compilateur.

## 13. Lecture seule pour les vues, écriture pour le parent

Une vue dérivée n'a ni `mutate` ni `setData`. Les écritures passent par l'endpoint de la procédure.

```ts
// Bad: there is no mutate on a derived view.
await store.todo.openTodos.mutate({ input: { id: 1 } })

// Good: write through the procedure, the view updates by itself.
await store.todo.toggle.mutate({ input: { id: 1 } })
```

Raison : la vue n'a pas de clé de cache propre à écrire, elle lit celle du parent.

## Pour aller plus loin

- Le guide [Modèles : définir et assembler](/guide/models), pour créer et assembler les modèles.
- Le guide [Ajouter un plugin TanStack Query](/guide/plugins), avec la persistance du cache.
- Le parcours [React](/guide/react) ou [Vanilla](/guide/vanilla).
- La [référence du modèle](/reference/model), où sont décrites toutes les méthodes d'un endpoint.
- Le guide [Rendu côté serveur (SSR)](/guide/ssr), pour préparer le cache sur le serveur.
- Le [glossaire](/glossary) pour le vocabulaire du projet.
