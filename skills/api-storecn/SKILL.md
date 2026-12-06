---
name: api-storecn
description: Utiliser pour ajouter api-storecn à un projet TypeScript — installer le paquet par le registry shadcn, déclarer le contrat d'une API, définir des modèles et les assembler dans un store, fournir un mock du client et écrire les tests. À déclencher quand l'utilisateur parle d'un store typé par un contrat d'API, de contrat, client, store, modèle (defineModel, createStore), vue dérivée ou mock api-storecn, ou veut installer api-storecn. Pas pour contribuer au dépôt.
---

# api-storecn

Un store typé par le contrat de votre API. Vos composants lisent les données sans savoir si elles viennent du réseau ou d'un mock.

api-storecn n'est pas une dépendance npm : la CLI shadcn **copie des fichiers `.ts`** dans votre projet, que vous pouvez lire et modifier.

## Règle : n'inventez pas d'API

Ces noms sont les seuls exportés. Pour un autre nom, lisez la référence avant d'écrire.

- Cœur (`index.ts`) : `apiProcedure`, `createApiContract`, `createApiClient`, `createApiSlice`, `createApiStore`, `createState`, `queryClientOf`, `safe`, `isDefinedError`, `apiErrorData`, `ApiError`.
- React (`react.ts`, paquet `api-storecn-react`) : `createStoreContext`, `StoreProvider`, `useStore`, `useSignalValue`.
- Fabrique d'un modèle : `api`, `createState`, `createEndpoint`, `createTempId`.
- Méthodes d'un endpoint : `call`, `fetch`, `mutate`, `getCached`, `setData`, `invalidate`, `cancel`, `queryKey`, `queryOptions`, `mutationOptions`, `customize`.

## 1. Installer

Prérequis : Node.js 22.18 ou plus, un projet TypeScript. React et `@tanstack/react-query` ne servent que pour les hooks.

```bash
npx shadcn@latest add WAROL52/api-storecn/api-storecn --yes
```

Pour les hooks React, ajoutez `api-storecn-react` ; pour partir d'un contrat oRPC, `api-storecn-orpc`.

Les fichiers du cœur (`contract.ts`, `endpoint.ts`, `errors.ts`, `state.ts`, `store.ts`, `index.ts`, `signals.ts`) arrivent **à la racine du projet**, à côté de `package.json`, même si le projet a un dossier `src/`. Vos propres fichiers vont dans `src/api/` ; depuis là, on importe le cœur avec `../../index.ts`.

Le test d'installation du dépôt (`pnpm run test:install`) installe depuis un fichier local, pas depuis la forme `owner/repo/item` : si cette forme échoue, signalez-le à l'utilisateur au lieu de deviner une autre commande.

Vérifiez : `npx tsc --noEmit` ne doit rien signaler. Les imports se terminent par `.ts`, donc le `tsconfig.json` doit accepter `allowImportingTsExtensions`.

## 2. Déclarer le contrat

Le contrat décrit l'API une seule fois. Chaque appel est une **procédure** typée par son entrée et sa sortie ; `undefined` veut dire « pas d'entrée ». Nommez les procédures par un verbe anglais (`getAll`, `create`, `toggle`, `delete`).

```ts [src/api/contract.ts]
import { apiProcedure, createApiContract } from "../../index.ts"

export interface Todo {
  id: number
  text: string
  done: boolean
}

export const contract = createApiContract({
  todo: {
    getAll: apiProcedure<undefined, Todo[]>(),
    create: apiProcedure<{ text: string }, Todo>(),
    toggle: apiProcedure<{ id: number }, Todo>(),
  },
})
```

Un `todo` est un **groupe** : un ensemble de procédures rangées sous un nom. Chaque procédure ajoutée ici doit exister dans le mock et dans le client réel (section 4).

## 3. Définir les modèles et les assembler

Un **modèle** décrit ce que le store expose pour un groupe. On le définit une fois, sans client, avec `defineModel`. Le store le lie au client à sa création.

```ts [src/api/store.ts]
import type { ApiClient } from "../../index.ts"
import { createApiStore } from "../../index.ts"
import { contract } from "./contract.ts"

export const apiStore = createApiStore(contract)

// Un modèle par groupe : la fabrique reçoit le contexte et renvoie ce que lisent les composants.
export const todoModel = apiStore.defineModel(
  "todo",
  ({ api, createState, createEndpoint, createTempId }) => ({
    ...api,
    filter: createState<"all" | "open">("all"),
    // Vue dérivée : filtre le cache de getAll, sans appel réseau de plus.
    openTodos: createEndpoint(api.getAll, {
      select: (todos) => todos.filter((todo) => !todo.done),
    }),
    // Écriture optimiste : la ligne apparaît tout de suite, avec un id provisoire.
    create: api.create.customize({
      optimistic: (on) => [
        on.getAll.append(({ text }) => ({ id: createTempId(), text, done: false })),
      ],
    }),
  }),
)

// Assemblage : une clé par groupe, la valeur est le modèle de ce groupe.
export function createTodoStore(client: ApiClient<typeof contract>) {
  return apiStore.createStore(client, { todo: todoModel })
}

export type TodoStore = ReturnType<typeof createTodoStore>
```

Créez le store **une fois**, hors des composants. Dans React, `createStoreContext(store)` renvoie `StoreProvider` et `useStore`, typés par le store : `useStore()` n'a pas de générique à écrire.

Règles à retenir :

- `defineModel(groupe, fabrique)` : le groupe doit exister dans le contrat, sinon erreur.
- La fabrique tourne **une fois par store**, pas à `defineModel` : n'y mettez ni appel réseau ni timer.
- `createEndpoint(parent, { select })` : vue dérivée, en lecture seule. `createEndpoint("nom", fn)` : endpoint personnalisé, dont le résultat va dans le cache.
- `createStore(client, { groupe: modele })` : la clé doit correspondre au groupe du modèle. Un store peut ne prendre que certains groupes ; le client couvre toujours tout le contrat.
- Un même modèle peut servir à plusieurs stores : chaque store a son cache, ses états et ses ids provisoires.
- Un `QueryClient` partagé est un choix explicite : passez `{ queryClient }` en troisième argument. Sans lui, chaque store en crée un neuf.

Pour assembler plusieurs groupes, ajoutez-les au contrat, au mock et au client, puis passez chaque modèle sous sa clé :

```ts
export const userModel = apiStore.defineModel("user", ({ api }) => ({ ...api }))

export function createAppStore(client: ApiClient<typeof contract>) {
  return apiStore.createStore(client, { todo: todoModel, user: userModel })
}
```

## 4. Écrire le client réel et le mock

Le **client** est le seul endroit où le réseau est utilisé. `createApiClient` exige une fonction pour chaque procédure du contrat : un oubli est signalé par TypeScript, et lève une erreur à la création.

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
    },
  }))
}
```

Une procédure absente du mock lève, à la création, l'erreur `procedure "todo.toggle" is missing from the client`.

Pour le client réel, écrivez la même forme avec `fetch` à l'intérieur de chaque fonction, sur le modèle de `src/api/client.ts` dans le guide [premier store](https://warol52.github.io/api-storecn/guide/first-store). Levez une erreur si `response.ok` est faux, pour ne jamais mettre en cache le corps d'une erreur.

## 5. Lire et écrire

| Méthode | Ce qu'elle fait |
| --- | --- |
| `call()` | Lit le cache ; appelle le serveur si rien n'est en cache. |
| `fetch()` | Appelle toujours le serveur et met le cache à jour. |
| `getCached()` | Lit le cache sans rien appeler ; `undefined` s'il est vide. |
| `mutate({ input })` | Écrit sur le serveur ; les listes du groupe sont marquées à recharger. |

```ts
await store.todo.create.mutate({ input: { text: "Buy bread" } })
const todos = await store.todo.getAll.fetch() // fetch, not call, after a write
```

Ne modifiez jamais le tableau renvoyé par `getCached()` : c'est celui du cache. Passez par `mutate` ou `setData` avec un nouveau tableau.

Une vue dérivée (`openTodos`) n'a ni `mutate` ni `setData` : écrivez sur la procédure parente (`toggle`).

## 6. Tester

Node fournit son lanceur de tests : rien à installer. Ajoutez au `package.json` :

```json
{ "scripts": { "test": "node --test \"src/**/*.test.ts\"" } }
```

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
```

Lancez `pnpm test`. Chaque test crée son propre store et son propre mock, et ne touche pas le réseau.

## 7. Bonnes méthodes

- **Un store par application**, créé une fois hors des composants : deux stores ne partagent rien.
- **`call()` pour lire, `fetch()` après une écriture** : `call()` peut rendre une valeur périmée juste après un `mutate`.
- **Ne jamais modifier le tableau de `getCached()`** : `setData(undefined, (old) => (old === undefined ? [todo] : [...old, todo]))`.
- **Filtrer avec une vue dérivée**, pas avec un second appel réseau.
- **Écriture optimiste** avec `customize({ optimistic })` : la restauration est automatique si l'écriture échoue et qu'aucune autre n'est en cours.
- **Erreurs là où on peut agir** : `mutate` rejette ; c'est l'appelant qui décide de ce que voit l'utilisateur.
- **Valider sur le serveur** : le paquet ne valide rien à l'exécution. Avec oRPC, c'est le schéma du serveur qui refuse une entrée invalide.
- **Mock et client sur le même contrat**, et un store neuf par test.
- **Plugin TanStack Query** (persistance, etc.) : le brancher sur le `QueryClient` du store (`createStore(client, models, { queryClient })`), à la même version que `@tanstack/query-core`. Voir [Ajouter un plugin](https://warol52.github.io/api-storecn/guide/plugins).

Détails et exemples : [Modèles](https://warol52.github.io/api-storecn/guide/models) et [Bonnes méthodes](https://warol52.github.io/api-storecn/guide/best-practices).

## Pièges fréquents

- `procedure "todo.x" is missing from the client` : ajoutez la procédure au mock et au client.
- `group "x" does not exist in the contract` : le nom passé à `defineModel` n'est pas un groupe du contrat.
- `key "todo" holds the model of group "user"` : la clé de `createStore` ne correspond pas au groupe du modèle.
- `"x" is already a procedure of group "todo"` ou `endpoint "x" is defined twice` : renommez l'endpoint personnalisé.
- Une valeur périmée après une écriture : utilisez `fetch()`, pas `call()`.
- `useStore must be called under StoreProvider` : le composant n'est pas rendu sous le `StoreProvider` créé par `createStoreContext` (paquet `api-storecn-react`).
- Un test React en `.tsx` : `node --test` ne lit pas le JSX. Utilisez un lanceur qui le compile.

Référence complète : https://warol52.github.io/api-storecn/ (guide pas à pas, guides React, Vanilla et bonnes méthodes, [modèles](https://warol52.github.io/api-storecn/guide/models), [référence du modèle](https://warol52.github.io/api-storecn/reference/model), [vue dérivée](https://warol52.github.io/api-storecn/reference/derived-view), glossaire).
