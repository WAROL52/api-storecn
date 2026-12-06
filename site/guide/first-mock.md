# Premier mock

Un **mock** est un faux client, qui vit en mémoire. Il répond comme le vrai client, mais sans réseau.

On s'en sert pour deux raisons : construire l'interface avant que le serveur existe, et tester le code sans lancer d'API.

## Le principe

Le mock reçoit le **même contrat** que le vrai client. TypeScript vérifie donc qu'il couvre tous les appels. Si le contrat change, le mock ne compile plus, et vous le corrigez tout de suite.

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
        return todo
      },
      toggle: async ({ id }) => {
        const todo = todos.find((item) => item.id === id)
        if (todo === undefined) throw new Error(`todo ${id} not found`)
        todo.done = !todo.done
        return { ...todo }
      },
      delete: async ({ id }) => {
        const index = todos.findIndex((item) => item.id === id)
        if (index >= 0) todos.splice(index, 1)
        return { id }
      },
    },
  }))
}
```

Ce qui se passe ici :

- Les données vivent dans le tableau `todos`, dans la mémoire de ce mock.
- `structuredClone` renvoie une copie. Un composant qui modifie la réponse ne change pas le mock par accident.
- Chaque fonction ressemble à un vrai appel : elle prend une entrée et renvoie une promesse de sortie.

## Utiliser le mock dans le store

Le store ne change pas. Seul le client change : on passe le mock à la place du vrai client.

```ts [src/api/demo.ts]
import { createMock } from "./mock.ts"
import { createTodoStore } from "./store.ts"

// Same store, same UI code. Only the client is in memory.
export const demoStore = createTodoStore(
  createMock([{ id: 1, text: "Read the docs", done: false }]),
)
```

Pour basculer vers le vrai serveur, remplacez `createMock(...)` par `createClient()`. Le reste de l'application ne sait pas que le client a changé.

Étape suivante : [tester](/guide/test).
