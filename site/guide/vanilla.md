# Vanilla (TypeScript pur)

Ce guide reprend le parcours du [premier store](/guide/first-store) sans React ni framework. Il n'y a pas de fournisseur : le store est créé une fois, puis passé aux fonctions qui en ont besoin.

## 1. Installer

Seul le cœur est nécessaire. Ne installez pas `api-storecn-react`.

```bash
npx shadcn@latest add WAROL52/api-storecn/api-storecn --yes
```

La CLI installe `@tanstack/query-core`, la seule dépendance du cœur. Le code de ce guide l'importe directement, pour s'abonner aux données.

## 2. Contrat, client, store et mock

Ce sont les mêmes fichiers que dans le [premier store](/guide/first-store) et le [premier mock](/guide/first-mock) : `contract.ts`, `client.ts`, `store.ts` et `mock.ts`. Le store `todo` expose déjà `filter` (un état) et `openTodos` (une vue dérivée).

## 3. Lire une valeur, sans composant

`store.todo.openTodos.call()` lit la vue : le cache du parent d'abord, le serveur si rien n'est en cache.

```ts [src/app/summary.ts]
import type { TodoStore } from "../api/store.ts"

// call() reads the cache first, then the server. Here it reads the derived view.
export async function summarize(store: TodoStore): Promise<string> {
  const open = await store.todo.openTodos.call()
  const all = await store.todo.getAll.call()
  return `${open.length} open out of ${all.length}`
}
```

## 4. S'abonner aux valeurs

Il y a deux sortes de valeurs, et deux façons de les suivre.

- **Un état local** (`createState`) : `subscribe` appelle la fonction tout de suite avec la valeur courante, puis à chaque changement. Elle renvoie une fonction qui arrête l'abonnement.
- **Une donnée du cache** (une liste, une vue) : `QueryObserver` de `@tanstack/query-core` reçoit le résultat à chaque changement du cache. Il charge la donnée quand on s'abonne.

```ts [src/app/todo-view.ts]
import { QueryObserver } from "@tanstack/query-core"
import { queryClientOf } from "../../index.ts"
import type { Todo } from "../api/contract.ts"
import type { TodoStore } from "../api/store.ts"

// onChange runs each time the open todos change, including the first load.
// The returned function stops the subscription.
export function watchOpenTodos(store: TodoStore, onChange: (todos: Todo[]) => void): () => void {
  const observer = new QueryObserver(queryClientOf(store), store.todo.openTodos.queryOptions())
  return observer.subscribe((result) => {
    if (result.data !== undefined) onChange(result.data)
  })
}

// onChange runs at once with the current filter, then on each change.
export function watchFilter(
  store: TodoStore,
  onChange: (filter: "all" | "open") => void,
): () => void {
  return store.todo.filter.subscribe(onChange)
}
```

Sans framework, `onChange` est la seule chose qui touche l'affichage : vous y écrivez dans le DOM, dans une console ou dans ce que vous voulez.

## 5. Brancher l'application

```ts [src/app/main.ts]
import { createClient } from "../api/client.ts"
import { createTodoStore } from "../api/store.ts"
import { watchFilter, watchOpenTodos } from "./todo-view.ts"

// One store for the whole application, created at startup.
const store = createTodoStore(createClient())

const stopOpen = watchOpenTodos(store, (todos) => {
  console.log(`open: ${todos.map((todo) => todo.text).join(", ")}`)
})
const stopFilter = watchFilter(store, (filter) => {
  console.log(`filter: ${filter}`)
})

// Loads the list. The open-todos subscriber runs again when the cache changes.
await store.todo.getAll.fetch()

// Later, when the view is removed:
stopOpen()
stopFilter()
```

## 6. Tester avec le mock

Un abonnement se teste comme le reste : on crée un mock, on s'abonne, on attend la valeur.

```ts [src/app/watch.test.ts]
import assert from "node:assert/strict"
import { test } from "node:test"
import { createMock } from "../api/mock.ts"
import { createTodoStore } from "../api/store.ts"
import { watchFilter, watchOpenTodos } from "./todo-view.ts"

test("the open-todos subscriber receives the open todos", async () => {
  const store = createTodoStore(
    createMock([
      { id: 1, text: "Read", done: false },
      { id: 2, text: "Walk", done: true },
    ]),
  )

  const received = await new Promise<string[]>((resolve) => {
    const stop = watchOpenTodos(store, (todos) => {
      stop()
      resolve(todos.map((todo) => todo.text))
    })
  })

  assert.deepEqual(received, ["Read"])
})

test("the filter subscriber sees each change", () => {
  const store = createTodoStore(createMock())
  const seen: string[] = []

  const stop = watchFilter(store, (filter) => {
    seen.push(filter)
  })
  store.todo.filter.set("open")
  stop()
  store.todo.filter.set("all")

  assert.deepEqual(seen, ["all", "open"])
})
```

## Pièges fréquents

- Un abonnement oublié : il continue à recevoir les changements, et garde la donnée en mémoire. Gardez la fonction renvoyée par `subscribe` et appelez-la quand la vue disparaît.
- Un abonnement qui ne reçoit rien : la donnée n'est pas encore chargée. Attendez le premier appel avec `result.data`, ou appelez `fetch()`.
- Un `call()` après une écriture : il peut rendre une valeur périmée. Utilisez `fetch()`.

Étapes suivantes : [les bonnes méthodes](/guide/best-practices) et la [référence du store](/reference/store).
