---
name: api-storecn
description: Utiliser pour ajouter api-storecn à un projet TypeScript — installer le paquet par le registry shadcn, déclarer le contrat d'une API, créer un store, fournir un mock du client et écrire les tests. À déclencher quand l'utilisateur parle d'un store typé par un contrat d'API, de contrat, client, store ou mock api-storecn, ou veut installer api-storecn. Pas pour contribuer au dépôt.
---

# api-storecn

Un store typé par le contrat de votre API. Vos composants lisent les données sans savoir si elles viennent du réseau ou d'un mock.

api-storecn n'est pas une dépendance npm : la CLI shadcn **copie des fichiers `.ts`** dans votre projet, que vous pouvez lire et modifier.

## 1. Installer

Prérequis : Node.js 22.18 ou plus, un projet TypeScript. React et `@tanstack/react-query` ne servent que pour les hooks.

```bash
npx shadcn@4.10.0 add WAROL52/api-storecn/api-storecn --yes
```

Pour les hooks React, ajoutez `api-storecn-react` ; pour partir d'un contrat oRPC, `api-storecn-orpc`.

Les fichiers du cœur (`contract.ts`, `endpoint.ts`, `state.ts`, `store.ts`, `index.ts`, `signals.ts`) arrivent **à la racine du projet**, à côté de `package.json`, même si le projet a un dossier `src/`. Vos propres fichiers vont dans `src/api/` ; depuis là, on importe le cœur avec `../../index.ts`.

Le test d'installation du dépôt (`npm run test:installation`) installe depuis un fichier local, pas depuis la forme `owner/repo/item` : si cette forme échoue, signalez-le à l'utilisateur au lieu de deviner une autre commande.

Vérifiez : `npx tsc --noEmit` ne doit rien signaler. Les imports se terminent par `.ts`, donc le `tsconfig.json` doit accepter `allowImportingTsExtensions`.

## 2. Déclarer le contrat

Le contrat décrit l'API une seule fois. Chaque appel est une **procédure** typée par son entrée et sa sortie ; `undefined` veut dire « pas d'entrée ».

```ts [src/api/contrat.ts]
import { apiProcedure, createApiContract } from "../../index.ts"

export interface Todo {
  id: number
  text: string
  done: boolean
}

export const contrat = createApiContract({
  todo: {
    getAll: apiProcedure<undefined, Todo[]>(),
    create: apiProcedure<{ text: string }, Todo>(),
    toggle: apiProcedure<{ id: number }, Todo>(),
  },
})
```

Un `todo` est un **groupe** : un ensemble de procédures rangées sous un nom.

## 3. Créer le store

Créez la fabrique une seule fois par contrat, puis décrivez chaque groupe avec `defineModel`.

```ts [src/api/store.ts]
import type { ApiClient } from "../../index.ts"
import { createApiStore } from "../../index.ts"
import { contrat } from "./contrat.ts"

const apiStore = createApiStore(contrat)

export const todoModele = apiStore.defineModel("todo", ({ api, createState, createEndpoint }) => ({
  ...api,
  filtre: createState<"tous" | "ouverts">("tous"),
  ouvertes: createEndpoint(api.getAll, {
    select: (todos) => todos.filter((todo) => !todo.done),
  }),
}))

export function creerStore(client: ApiClient<typeof contrat>) {
  return apiStore.createStore(client, { todo: todoModele })
}

export type Store = ReturnType<typeof creerStore>
```

Chaque store a son propre cache : deux stores ne partagent rien. La vue `ouvertes` (`createEndpoint` avec `select`) filtre le résultat du parent sans appel réseau de plus.

## 4. Écrire le client réel et le mock

Le **client** est le seul endroit où le réseau est utilisé. `createApiClient` exige une fonction pour chaque procédure du contrat : un oubli est signalé par TypeScript.

Le **mock** est un client en mémoire, typé par le même contrat. Il sert à développer sans serveur et à tester.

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
        const todo = todos.find((t) => t.id === id)
        if (!todo) throw new Error(`tâche ${id} introuvable`)
        todo.done = !todo.done
        return structuredClone(todo)
      },
    },
  }))
}
```

Pour le client réel, écrivez la même forme avec `fetch` à l'intérieur de chaque fonction, sur le modèle de `src/api/client.ts` dans le guide (`premier-store`). Vérifiez `reponse.ok` dans votre vrai code : le guide ne le fait pas.

## 5. Lire et écrire

| Méthode | Ce qu'elle fait |
| --- | --- |
| `call()` | Lit le cache ; appelle le serveur si rien n'est en cache. |
| `fetch()` | Appelle toujours le serveur et met le cache à jour. |
| `getCached()` | Lit le cache sans rien appeler ; `undefined` s'il est vide. |
| `mutate({ input })` | Écrit sur le serveur ; les listes du groupe sont marquées à recharger. |

```ts
await store.todo.create.mutate({ input: { text: "Acheter du pain" } })
const todos = await store.todo.getAll.fetch() // fetch, pas call, après une écriture
```

## 6. Tester

Node fournit son lanceur de tests : rien à installer. Ajoutez au `package.json` :

```json
{ "scripts": { "test": "node --test \"src/**/*.test.ts\"" } }
```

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
```

Lancez `npm test`. Chaque test crée son propre store et son propre mock, et ne touche pas le réseau.

## Pièges fréquents

- « absente du client » : le client ou le mock ne fournit pas une procédure du contrat. Ajoutez-la.
- Une valeur périmée après une écriture : utilisez `fetch()`, pas `call()`.
- Un hook React qui lève une erreur : `useStore` doit être appelé sous `StoreProvider` (paquet `api-storecn-react`).

Référence complète : https://warol52.github.io/api-storecn/ (guide pas à pas, référence de l'API, glossaire).
