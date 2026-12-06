# Tester

Le mock est déjà un faux serveur. Il ne reste qu'à écrire les tests.

Node.js fournit son propre lanceur de tests (`node:test`) et l'assertion (`node:assert`). Rien à installer.

## Le script pnpm

Dans votre `package.json`, ajoutez un script :

```json
{
  "scripts": {
    "test": "node --test \"src/**/*.test.ts\""
  }
}
```

Lancez-le avec `pnpm test`.

## Un premier test

Le test utilise le mock, donc il n'appelle jamais le réseau.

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

test("toggling a todo changes its done state", async () => {
  const store = createTodoStore(createMock([{ id: 1, text: "Read", done: false }]))

  const todo = await store.todo.toggle.mutate({ input: { id: 1 } })

  assert.equal(todo.done, true)
})

test("a new store has nothing in its cache", () => {
  const store = createTodoStore(createMock())

  // Nothing has been loaded yet, so the cache is empty.
  assert.equal(store.todo.getAll.getCached(), undefined)
})
```

## Ce que ces tests vérifient

- Votre logique de store : le cache, les écritures, les vues.
- Vos règles métier, si vous en ajoutez autour du store.

Ils ne vérifient pas le réseau. Pour cela, il faut un test d'intégration avec un vrai serveur, ce qui sort de ce guide.

## Pièges fréquents

- Un test qui échoue avec "is missing from the client" : le mock ne fournit pas un appel du contrat. Ajoutez-le.
- Un test qui lit une valeur ancienne : après une écriture, utilisez `fetch()` et non `call()`.
- Des tests qui s'influencent : chaque test crée son propre store et son propre mock. Ne partagez pas une variable entre deux tests.

Pour les règles d'organisation des tests, voir [les bonnes méthodes](/guide/best-practices). Pour les appels d'API, voir la [référence du client](/reference/client). Pour le vocabulaire, voir le [glossaire](/glossary).
