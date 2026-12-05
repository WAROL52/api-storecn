# Store

Le store relie un client et des modèles. Il fournit à chaque composant les appels, le cache et les états.

## `createApiStore(contrat)`

Renvoie une fabrique, à créer une seule fois par contrat. Elle a trois parties :

- `contract` : le contrat d'origine.
- `defineModel(groupe, fabrique)` : décrit un modèle. Ne crée encore rien.
- `createStore(client, modeles, options?)` : crée le store, à partir d'un client et d'un objet de modèles.

## `createStore`

```ts
const store = apiStore.createStore(client, { todo: todoModele }, { queryClient })
```

- Les clés de l'objet de modèles sont des groupes du contrat. Une clé inconnue est refusée, à la compilation comme à l'exécution.
- Chaque store a son propre cache. Deux stores ne partagent rien, même avec le même client.
- L'option `queryClient` est facultative. Sans elle, le store crée son propre cache.
- La fabrique d'un modèle tourne une fois par store, au moment de `createStore`, et jamais à `defineModel`.

## `queryClientOf(store)`

Renvoie le cache (un `QueryClient` de TanStack Query) d'un store créé par `createStore`. Pour un autre objet, elle lève une erreur.

```ts [src/exemples/store-options.ts]
import { QueryClient } from "@tanstack/query-core"
import { createApiStore, queryClientOf } from "../../index.ts"
import { contrat } from "../api/contrat.ts"
import { creerMock } from "../api/mock.ts"

const apiStore = createApiStore(contrat)
const todoModele = apiStore.defineModel("todo", ({ api }) => ({ ...api }))

const queryClient = new QueryClient()
export const store = apiStore.createStore(creerMock(), { todo: todoModele }, { queryClient })

// Vrai : on a passé notre propre cache.
export const memeCache = queryClientOf(store) === queryClient
```

## Dans React

Le paquet optionnel `api-storecn-react` fournit trois éléments.

- `StoreProvider` : place le store et son cache sous un arbre de composants.
- `useStore<Store>()` : renvoie le store. Hors de `StoreProvider`, il lève une erreur.
- `useSignalValue(etat)` : renvoie la valeur d'un état local, et met le composant à jour quand elle change.

```tsx [src/exemples/react-liste.tsx]
import { useQuery } from "@tanstack/react-query"
import { creerMock } from "../api/mock.ts"
import { type Store, creerStore } from "../api/store.ts"
import { StoreProvider, useSignalValue, useStore } from "../../react.ts"

const store = creerStore(creerMock([{ id: 1, text: "Lire", done: false }]))

function Liste() {
  const s = useStore<Store>()
  const { data } = useQuery(s.todo.getAll.queryOptions())
  const filtre = useSignalValue(s.todo.filtre)

  return (
    <ul>
      <li>Filtre : {filtre}</li>
      {data?.map((todo) => (
        <li key={todo.id}>{todo.text}</li>
      ))}
    </ul>
  )
}

export function App() {
  return (
    <StoreProvider store={store}>
      <Liste />
    </StoreProvider>
  )
}
```

Suite : [le modèle](/reference/modele).
