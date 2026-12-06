# Store

Le store relie un client et des modèles. Il fournit à chaque composant les appels, le cache et les états.

## `createApiStore(contract)`

Renvoie une fabrique, à créer une seule fois par contrat. Elle a trois parties :

- `contract` : le contrat d'origine.
- `defineModel(group, factory)` : décrit un modèle. Ne crée encore rien.
- `createStore(client, models, options?)` : crée le store, à partir d'un client et d'un objet de modèles.

## `createStore`

```ts
const store = apiStore.createStore(client, { todo: todoModel }, { queryClient })
```

- Les clés de l'objet de modèles sont des groupes du contrat. Une clé inconnue est refusée, à la compilation comme à l'exécution.
- Chaque store a son propre cache. Deux stores ne partagent rien, même avec le même client.
- L'option `queryClient` est facultative. Sans elle, le store crée son propre cache.
- La fabrique d'un modèle tourne une fois par store, au moment de `createStore`, et jamais à `defineModel`.

## `queryClientOf(store)`

Renvoie le cache (un `QueryClient` de TanStack Query) d'un store créé par `createStore`. Pour un autre objet, elle lève une erreur.

```ts [src/examples/store-options.ts]
import { QueryClient } from "@tanstack/query-core"
import { createApiStore, queryClientOf } from "../../index.ts"
import { contract } from "../api/contract.ts"
import { createMock } from "../api/mock.ts"

const apiStore = createApiStore(contract)
const todoModel = apiStore.defineModel("todo", ({ api }) => ({ ...api }))

const queryClient = new QueryClient()
export const store = apiStore.createStore(createMock(), { todo: todoModel }, { queryClient })

// True: we passed our own cache.
export const sameCache = queryClientOf(store) === queryClient
```

## Dans React

Le paquet optionnel `api-storecn-react` fournit trois éléments. Le [guide React](/guide/react) les met en place pas à pas.

- `StoreProvider` : place le store et son cache sous un arbre de composants.
- `useStore<Store>()` : renvoie le store. Hors de `StoreProvider`, il lève une erreur.
- `useSignalValue(state)` : renvoie la valeur d'un état local, et met le composant à jour quand elle change.

```tsx [src/examples/react-list.tsx]
import { useQuery } from "@tanstack/react-query"
import { StoreProvider, useSignalValue, useStore } from "../../react.ts"
import { createMock } from "../api/mock.ts"
import { type TodoStore, createTodoStore } from "../api/store.ts"

const store = createTodoStore(createMock([{ id: 1, text: "Read", done: false }]))

function List() {
  const s = useStore<TodoStore>()
  const { data } = useQuery(s.todo.getAll.queryOptions())
  const filter = useSignalValue(s.todo.filter)

  return (
    <ul>
      <li>Filter: {filter}</li>
      {data?.map((todo) => (
        <li key={todo.id}>{todo.text}</li>
      ))}
    </ul>
  )
}

export function App() {
  return (
    <StoreProvider store={store}>
      <List />
    </StoreProvider>
  )
}
```

Suite : [le modèle](/reference/model).
