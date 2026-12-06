# Modèles : définir et assembler

Un **modèle** décrit ce que le store expose pour un groupe du contrat : ses endpoints, ses états et ses vues. On le définit une fois, sans client. Le store le lie au client au moment de sa création.

Cette page suit le chemin complet, du contrat au store. Chaque exemple titré est compilé par `pnpm run docs:check`.

## Vue d'ensemble

Un fichier par groupe, et un store qui les assemble :

```text
src/models/
  contract.ts    le contrat : un groupe par domaine
  api-store.ts   createApiStore(contract), une seule fois
  todo.ts        le modèle du groupe todo
  user.ts        le modèle du groupe user
  app-store.ts   l'assemblage : createStore(client, { todo, user })
  client.ts      le client, d'un bloc ou par tranches
```

## 1. Déclarer le contrat

Un groupe par domaine, une procédure par action.

```ts [src/models/contract.ts]
import { apiProcedure, createApiContract } from "../../index.ts"

export interface Todo {
  id: number
  text: string
  done: boolean
}

export interface User {
  id: number
  name: string
}

export const contract = createApiContract({
  todo: {
    getAll: apiProcedure<undefined, Todo[]>(),
    create: apiProcedure<{ text: string }, Todo>(),
    toggle: apiProcedure<{ id: number }, Todo>(),
  },
  user: {
    me: apiProcedure<undefined, User>(),
  },
})
```

## 2. Créer la fabrique, une seule fois

`createApiStore(contract)` lie le contrat aux modèles. Gardez-la dans son fichier : chaque modèle l'importe, et aucun ne redéclare le contrat.

```ts [src/models/api-store.ts]
import { createApiStore } from "../../index.ts"
import { contract } from "./contract.ts"

export const apiStore = createApiStore(contract)
```

## 3. Définir un modèle par groupe

`defineModel(groupe, fabrique)` prend le nom d'un groupe du contrat. La fabrique reçoit un contexte, et renvoie l'objet que les composants liront :

- `api` : un endpoint par procédure du groupe.
- `createState` : un état local, que les composants observent.
- `createEndpoint` : une vue dérivée, ou un endpoint personnalisé.
- `createTempId` : un id provisoire négatif, pour une ligne ajoutée avant la réponse du serveur.

```ts [src/models/todo.ts]
import { apiStore } from "./api-store.ts"

export const todoModel = apiStore.defineModel(
  "todo",
  ({ api, createEndpoint, createState, createTempId }) => ({
    ...api,
    // État local : une valeur que les composants observent.
    filter: createState<"all" | "open">("all"),
    // Vue dérivée : filtre le cache de getAll, sans appel réseau.
    openTodos: createEndpoint(api.getAll, {
      select: (todos) => todos.filter((todo) => !todo.done),
    }),
    // Endpoint personnalisé : sa fonction tourne à chaque call, et son résultat va dans le cache.
    openCount: createEndpoint<undefined, number>("openCount", async () => {
      const todos = await api.getAll.call()
      return todos.filter((todo) => !todo.done).length
    }),
    // Écriture optimiste : la ligne apparaît tout de suite, avec un id provisoire.
    create: api.create.customize({
      optimistic: (on) => [
        on.getAll.append(({ text }) => ({ id: createTempId(), text, done: false })),
      ],
    }),
  }),
)
```

Une vue dérivée n'a pas de `mutate` : les écritures passent par la procédure parente. Un endpoint personnalisé n'a pas de procédure serveur derrière lui.

```ts [src/models/user.ts]
import { apiStore } from "./api-store.ts"

export const userModel = apiStore.defineModel("user", ({ api }) => ({ ...api }))
```

## 4. Assembler les modèles dans un store

`createStore(client, modèles)` prend un objet : chaque clé est un groupe du contrat, et chaque valeur est le modèle de ce groupe.

```ts [src/models/app-store.ts]
import type { ApiClient } from "../../index.ts"
import { apiStore } from "./api-store.ts"
import { contract } from "./contract.ts"
import { todoModel } from "./todo.ts"
import { userModel } from "./user.ts"

export function createAppStore(client: ApiClient<typeof contract>) {
  return apiStore.createStore(client, { todo: todoModel, user: userModel })
}

export type AppStore = ReturnType<typeof createAppStore>
```

Le store expose une propriété par groupe : `store.todo.openTodos`, `store.user.me`.

## 5. Fournir le client

Un client s'écrit d'un bloc avec `createApiClient`, ou par tranches avec `createApiSlice`. Dans les deux cas, `createApiClient` vérifie que chaque procédure du contrat est fournie.

```ts [src/models/client.ts]
import { createApiClient, createApiSlice } from "../../index.ts"
import { contract } from "./contract.ts"

// Une tranche par groupe : chacune est typée par son groupe du contrat.
const todoSlice = createApiSlice(contract.todo, () => ({
  getAll: async () => [],
  create: async ({ text }) => ({ id: 1, text, done: false }),
  toggle: async ({ id }) => ({ id, text: "", done: true }),
}))

export const client = createApiClient(contract, () => ({
  todo: todoSlice,
  user: { me: async () => ({ id: 1, name: "Ada" }) },
}))
```

Le store se crée ensuite à partir du client :

```ts [src/models/usage.ts]
import { createAppStore } from "./app-store.ts"
import { client } from "./client.ts"

const store = createAppStore(client)

await store.todo.create.mutate({ input: { text: "Buy bread" } })
export const open = await store.todo.openTodos.call()
```

## 6. Ce que la création vérifie

Ces erreurs sont levées à l'exécution, avec le texte du paquet :

| Message | Levé par | Cause |
| --- | --- | --- |
| `group "x" does not exist in the contract` | `defineModel` | Le nom n'est pas un groupe du contrat. |
| `key "todo" holds the model of group "user"` | `createStore` | Une clé ne correspond pas au groupe de son modèle. |
| `"x" is already a procedure of group "todo"` | `createStore` | Un endpoint personnalisé reprend le nom d'une procédure. |
| `endpoint "x" is defined twice in "todo"` | `createStore` | Deux endpoints personnalisés ont le même nom. |
| `procedure "todo.getAll" is missing from the client` | `createApiClient`, `createStore` | Le client ne fournit pas une procédure du contrat. |

TypeScript signale la plupart de ces cas avant l'exécution.

## 7. Règles d'assemblage

- Une clé par groupe : un store ne contient qu'un modèle par groupe.
- La fabrique tourne **une fois par store**. Les états (`createState`) et les ids provisoires ne sont donc jamais partagés entre deux stores.
- Ne lancez ni appel réseau ni timer dans la fabrique : elle tourne à chaque création de store.
- Un même modèle peut servir à plusieurs stores : chacun a son cache et ses états.
- Un store peut ne prendre que certains groupes. Le client, lui, couvre toujours tout le contrat.
- Un `QueryClient` partagé est un choix explicite : passez `{ queryClient }` en troisième argument. Sans lui, chaque store en crée un neuf.

## 8. Dans React

`createStoreContext(store)` (paquet `api-storecn-react`) renvoie un `StoreProvider` et un `useStore` typés par le store :

```ts
export const { StoreProvider, useStore } = createStoreContext(createAppStore(client))
```

Le guide [React](/guide/react) montre l'usage complet dans un composant.

## Pour aller plus loin

- [Référence du modèle](/reference/model) : toutes les méthodes d'un endpoint.
- [Vue dérivée](/reference/derived-view) : le détail de `select`.
- [Bonnes méthodes](/guide/best-practices).
