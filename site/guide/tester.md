# Tester

Le mock est déjà un faux serveur. Il ne reste qu'à écrire les tests.

Node.js fournit son propre lanceur de tests (`node:test`) et l'assertion (`node:assert`). Rien à installer.

## Le script npm

Dans votre `package.json`, ajoutez un script :

```json
{
  "scripts": {
    "test": "node --test \"src/**/*.test.ts\""
  }
}
```

Lancez-le avec `npm test`.

## Un premier test

Le test utilise le mock, donc il n'appelle jamais le réseau.

```ts [src/api/todo.test.ts]
import assert from "node:assert/strict"
import { test } from "node:test"
import { creerMock } from "./mock.ts"
import { creerStore } from "./store.ts"

test("créer une tâche la fait apparaître dans la liste", async () => {
  const store = creerStore(creerMock())

  await store.todo.create.mutate({ input: { text: "Acheter du pain" } })
  const todos = await store.todo.getAll.fetch()

  assert.equal(todos.length, 1)
  assert.equal(todos[0]?.text, "Acheter du pain")
})

test("cocher une tâche change son état", async () => {
  const store = creerStore(creerMock([{ id: 1, text: "Lire", done: false }]))

  const todo = await store.todo.toggle.mutate({ input: { id: 1 } })

  assert.equal(todo.done, true)
})

test("un store neuf n'a rien en cache", () => {
  const store = creerStore(creerMock())

  // Rien n'a été chargé : le cache est vide.
  assert.equal(store.todo.getAll.getCached(), undefined)
})
```

## Ce que ces tests vérifient

- Votre logique de store : le cache, les écritures, les vues.
- Vos règles métier, si vous en ajoutez autour du store.

Ils ne vérifient pas le réseau. Pour cela, il faut un test d'intégration avec un vrai serveur, ce qui sort de ce guide.

## Pièges fréquents

- Un test qui échoue avec « absente du client » : le mock ne fournit pas un appel du contrat. Ajoutez-le.
- Un test qui lit une valeur ancienne : après une écriture, utilisez `fetch()` et non `call()`.
- Des tests qui s'influencent : chaque test crée son propre store et son propre mock. Ne partagez pas une variable entre deux tests.

Pour les appels d'API, voir la [référence du client](/reference/client). Pour le vocabulaire, voir le [glossaire](/glossaire).
