# Premier store

On construit un store pour une liste de tâches. Il faut trois fichiers, dans cet ordre : le contrat, le client, puis le store.

Les exemples supposent l'installation faite à l'étape précédente, avec les fichiers du cœur à la racine du projet, comme l'indique l'étape 1.

## 1. Décrire l'API : le contrat

Le contrat dit ce que l'API sait faire. Chaque appel (on parle de **procédure**) a un type d'entrée et un type de sortie.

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
    delete: apiProcedure<{ id: number }, { id: number }>(),
  },
})
```

- `todo` est un **groupe** : un ensemble d'appels rangés ensemble.
- `undefined` veut dire « pas d'entrée ».
- Le contrat ne dit pas si un appel lit ou écrit. C'est vous qui le choisissez au moment de l'appeler.

## 2. Écrire le client

Le client fait les vrais appels réseau. C'est le seul endroit où le réseau est utilisé.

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
      delete: async ({ id }) =>
        readJson<{ id: number }>(await fetch(`${baseUrl}/todo/${id}`, { method: "DELETE" })),
    },
  }))
}
```

- `createApiClient` vérifie, à la création, qu'aucun appel du contrat ne manque. Si vous oubliez `delete`, vous le voyez tout de suite, et TypeScript le signale aussi.
- `readJson` lève une erreur si la réponse n'est pas OK. Le store ne met donc jamais en cache le corps d'une erreur.

## 3. Créer le store

```ts [src/api/store.ts]
import type { ApiClient } from "../../index.ts"
import { createApiStore } from "../../index.ts"
import { contract } from "./contract.ts"

const apiStore = createApiStore(contract)

export const todoModel = apiStore.defineModel("todo", ({ api, createState, createEndpoint }) => ({
  ...api,
  filter: createState<"all" | "open">("all"),
  openTodos: createEndpoint(api.getAll, {
    select: (todos) => todos.filter((todo) => !todo.done),
  }),
}))

export function createTodoStore(client: ApiClient<typeof contract>) {
  return apiStore.createStore(client, { todo: todoModel })
}

export type TodoStore = ReturnType<typeof createTodoStore>
```

Ce fichier fait trois choses :

- `createApiStore(contract)` prépare la fabrique. On la fait une seule fois.
- `defineModel("todo", …)` décrit ce que le groupe `todo` expose aux composants. Ici, on reprend tous les appels avec `...api`, et on ajoute un état (`filter`) et une vue (`openTodos`). La vue est expliquée dans la [référence](/reference/derived-view).
- `createStore(client, { todo: todoModel })` crée le store. Chaque store a son propre cache : deux stores ne se partagent rien.

## 4. Utiliser le store

```ts [src/api/add-todo.ts]
import { createClient } from "./client.ts"
import { createTodoStore } from "./store.ts"

const store = createTodoStore(createClient())

export async function addAndCount(text: string) {
  await store.todo.create.mutate({ input: { text } })

  // call() returns the cache when it has a value. fetch() always asks the server.
  const todos = await store.todo.getAll.fetch()
  console.log(`${todos.length} todo(s)`)
  return todos
}
```

Les quatre gestes à retenir :

| Méthode | Ce qu'elle fait |
| --- | --- |
| `call()` | Lit le cache. Si rien n'est en cache, appelle le serveur. |
| `fetch()` | Appelle toujours le serveur, et met le cache à jour. |
| `getCached()` | Lit le cache, sans rien appeler. Rend `undefined` s'il est vide. |
| `mutate({ input })` | Écrit sur le serveur. Ensuite, les listes du groupe sont marquées à recharger. |

::: tip Après une écriture
`call()` peut rendre une valeur en cache, même périmée. Si vous voulez la liste fraîche, utilisez `fetch()`. Dans React, les composants qui affichent la liste se mettent à jour seuls.
:::

Étapes suivantes : [le premier mock](/guide/first-mock), pour travailler sans serveur, puis les parcours [React](/guide/react) ou [Vanilla](/guide/vanilla).
