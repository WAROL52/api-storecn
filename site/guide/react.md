# React

Ce guide reprend le parcours du [premier store](/guide/first-store), avec React. Le contrat, le client, le store et le mock sont les mêmes : React ne change que la façon de lire et d'écrire les données.

Il faut React 19 et `@tanstack/react-query`.

## 1. Installer

```bash
npx shadcn@4.10.0 add WAROL52/api-storecn/api-storecn --yes
npx shadcn@4.10.0 add WAROL52/api-storecn/api-storecn-react --yes
```

Le second item ajoute `react.ts` à la racine du projet, à côté de `index.ts`. Il déclare `@tanstack/react-query` et `react` comme dépendances. Vérifiez qu'ils figurent dans votre `package.json`.

## 2. Déclarer le store

Le store se déclare comme dans le [premier store](/guide/first-store) : un contrat dans `src/api/contract.ts`, un client dans `src/api/client.ts`, et `createTodoStore` dans `src/api/store.ts`. React n'ajoute rien à cette étape.

Le store est créé **une seule fois**, en dehors des composants. C'est lui qui possède le cache : le recréer dans un composant vide le cache à chaque rendu.

## 3. Fournir le store : `StoreProvider`

`StoreProvider` place le store et son cache sous un arbre de composants. Tout composant enfant peut ensuite lire le store.

```tsx [src/app/app.tsx]
import { StoreProvider } from "../../react.ts"
import { createClient } from "../api/client.ts"
import { createTodoStore } from "../api/store.ts"
import { AddTodo } from "./add-todo.tsx"
import { TodoList } from "./todo-list.tsx"

// Created once, outside the component tree: the store owns the cache.
const store = createTodoStore(createClient())

export function App() {
  return (
    <StoreProvider store={store}>
      <TodoList />
      <AddTodo />
    </StoreProvider>
  )
}
```

## 4. Lire une valeur

`useStore<TodoStore>()` renvoie le store fourni par `StoreProvider`. `queryOptions()` donne les options de `useQuery`, avec la clé de cache du store. `useSignalValue` lit un état local et relance le rendu quand il change.

```tsx [src/app/todo-list.tsx]
import { useQuery } from "@tanstack/react-query"
import { useSignalValue, useStore } from "../../react.ts"
import type { TodoStore } from "../api/store.ts"

export function TodoList() {
  const store = useStore<TodoStore>()
  // Same cache key as store.todo.getAll: no extra request when it is already loaded.
  const { data: todos, isPending } = useQuery(store.todo.getAll.queryOptions())
  // A derived view: it reads the cache of getAll and applies select.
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

## 5. Muter

`useMutation(store.todo.create.mutationOptions())` branche une écriture sur le store. Après l'écriture, le store marque les listes du groupe comme périmées : `TodoList` se met à jour sans code de plus.

```tsx [src/app/add-todo.tsx]
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useStore } from "../../react.ts"
import type { TodoStore } from "../api/store.ts"

export function AddTodo() {
  const store = useStore<TodoStore>()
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

## 6. Tester avec un mock

Le composant se teste avec le mock du [premier mock](/guide/first-mock). On remplit le cache avec `setData`, puis on rend le composant sur le serveur pour vérifier le HTML produit. C'est ce que fait le paquet pour ses propres tests React.

```tsx [src/app/todo-list.test.tsx]
import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { StoreProvider } from "../../react.ts"
import { createMock } from "../api/mock.ts"
import { createTodoStore } from "../api/store.ts"
import { TodoList } from "./todo-list.tsx"

test("the list shows the cached todos", () => {
  const store = createTodoStore(createMock())
  store.todo.getAll.setData(undefined, [{ id: 1, text: "Read", done: false }])

  const html = renderToString(createElement(StoreProvider, { store }, createElement(TodoList)))

  assert.match(html, /Read/)
})
```

::: tip Le lanceur doit lire le JSX
`node --test` lit le TypeScript, pas le JSX. Pour un fichier `.tsx`, utilisez un lanceur qui compile le JSX (par exemple Vitest). Les tests de données, eux, restent des fichiers `.ts` lancés par `node --test`.
:::

## Pièges fréquents

- « useStore doit être appelé sous StoreProvider » : le composant est rendu hors de `StoreProvider`. Placez le provider plus haut dans l'arbre.
- Un store créé dans un composant : chaque rendu crée un cache neuf, et les données se rechargent sans cesse. Créez-le hors du composant.
- `call()` dans un composant : un composant lit avec `useQuery` et `queryOptions()`. `call()` est pour le code hors React.

Étapes suivantes : [les bonnes méthodes](/guide/best-practices) et la [référence du store](/reference/store), qui décrit les hooks.
