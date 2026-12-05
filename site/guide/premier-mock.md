# Premier mock

Un **mock** est un faux client, qui vit en mémoire. Il répond comme le vrai client, mais sans réseau.

On s'en sert pour deux raisons : construire l'interface avant que le serveur existe, et tester le code sans lancer d'API.

## Le principe

Le mock reçoit le **même contrat** que le vrai client. TypeScript vérifie donc qu'il couvre tous les appels. Si le contrat change, le mock ne compile plus, et vous le corrigez tout de suite.

```ts [src/api/mock.ts]
import { createApiClient } from "../../index.ts"
import { contrat, type Todo } from "./contrat.ts"

export function creerMock(depart: readonly Todo[] = []) {
  // Une copie : le mock ne doit pas partager ses données avec l'appelant.
  const todos: Todo[] = structuredClone([...depart])
  let prochainId = todos.reduce((max, todo) => Math.max(max, todo.id), 0) + 1

  return createApiClient(contrat, () => ({
    todo: {
      getAll: async () => structuredClone(todos),
      create: async ({ text }) => {
        const todo: Todo = { id: prochainId, text, done: false }
        prochainId += 1
        todos.push(todo)
        return todo
      },
      toggle: async ({ id }) => {
        const todo = todos.find((item) => item.id === id)
        if (todo === undefined) throw new Error("tâche " + id + " introuvable")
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
import { creerMock } from "./mock.ts"
import { creerStore } from "./store.ts"

// Même store, même code d'interface. Seul le client est en mémoire.
export const storeDeDemo = creerStore(
  creerMock([{ id: 1, text: "Lire la documentation", done: false }]),
)
```

Pour basculer vers le vrai serveur, remplacez `creerMock(...)` par `creerClient()`. Le reste de l'application ne sait pas que le client a changé.

Étape suivante : [tester](/guide/tester).
