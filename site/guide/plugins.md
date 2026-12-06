# Ajouter un plugin TanStack Query

Un plugin TanStack Query agit sur le `QueryClient`. Dans api-storecn, ce client appartient au store : le plugin doit donc recevoir **le même** client que le store.

Cette page prend `persistQueryClient` avec `createAsyncStoragePersister`, pour garder le cache dans le stockage du navigateur. La méthode de la dernière section vaut pour tout autre plugin.

## 1. Partager le QueryClient du store

Créez le client, puis passez-le au store. `queryClientOf(store)` rend ce même client.

```ts
const DAY = 24 * 60 * 60 * 1000

const queryClient = new QueryClient({
  defaultOptions: { queries: { gcTime: DAY } },
})

const store = apiStore.createStore(client, { todo: todoModel }, { queryClient })
// queryClientOf(store) === queryClient
```

Importez `QueryClient` depuis `@tanstack/query-core` ou `@tanstack/react-query` : une seule copie du cœur doit être installée.

## 2. Installer à la même version

Le plugin doit utiliser la même version de `@tanstack/query-core` que le projet. Un écart installe deux copies du cœur, et le cache ne se partage plus.

Dans ce dépôt, le cœur est en `5.106.1` :

```bash
pnpm add @tanstack/query-async-storage-persister@5.106.1 @tanstack/react-query-persist-client@5.106.1
```

Les versions `5.108.x` des plugins demandent `@tanstack/query-core` en `5.108.x` : ne les mélangez pas avec le cœur en `5.106.1`. Après installation, `node_modules/.pnpm` ne doit contenir qu'un dossier `@tanstack+query-core@…`.

## 3. Créer le persister

`createAsyncStoragePersister` prend un `storage`. Il est obligatoire, et vaut `undefined` pour le rendu côté serveur. Les autres options ont une valeur par défaut :

- `key` : `REACT_QUERY_OFFLINE_CACHE`.
- `throttleTime` : 1000 ms entre deux écritures.
- `serialize` et `deserialize` : `JSON.stringify` et `JSON.parse`.
- `retry` : aucune nouvelle tentative par défaut.

```ts
const persister = createAsyncStoragePersister({
  storage: typeof window === "undefined" ? undefined : window.localStorage,
  throttleTime: 1000,
})
```

`window.localStorage` peut valoir `null` dans certaines WebViews Android.

## 4. Restaurer avant le premier rendu

`persistQueryClient` renvoie un couple `[arrêt, restauration]`. La restauration est asynchrone : attendez-la avant de rendre l'application, sinon une requête peut partir pendant la lecture du cache.

```ts
const [stopPersisting, restored] = persistQueryClient({
  queryClient,
  persister,
  maxAge: DAY,
  buster: "v1",
})
await restored
// Seulement maintenant : rendre l'application.
```

`PersistQueryClientProvider` remplace `QueryClientProvider`. `StoreProvider` fournit déjà ce provider : préférez `persistQueryClient` avant le rendu, comme ci-dessus.

## 5. Régler gcTime et maxAge

Sans `gcTime` sur le `QueryClient`, le cache restauré est supprimé après 5 minutes d'inactivité. Réglez `gcTime` au moins égal à `maxAge` (24 heures par défaut). La valeur maximale est d'environ 24 jours, limite de `setTimeout`. `Infinity` désactive la collecte.

## 6. Invalider le cache avec buster

Changez `buster` quand la forme des données change. Un cache sauvegardé avec un autre `buster` est supprimé à la restauration.

## 7. Choisir ce qui est persisté

Le cache est écrit en clair dans le stockage. Ne persistez pas de données sensibles : `shouldDehydrateQuery` filtre les requêtes à sauvegarder. Par défaut, seules les requêtes en `success` sont sauvegardées.

```ts
persistQueryClient({
  queryClient,
  persister,
  buster: "v1",
  dehydrateOptions: {
    shouldDehydrateQuery: (query) =>
      query.queryKey[0] === "todo" && query.state.status === "success",
  },
})
```

## 8. Après une restauration : call ou fetch

Les données restaurées sont là tout de suite. `getCached()` et `call()` les rendent sans appel réseau. Pour une donnée fraîche, appelez `fetch()`, comme après une écriture (voir [les bonnes méthodes](/guide/best-practices)).

## 9. Arrêter et effacer

- `stopPersisting()` arrête la sauvegarde. Gardez-le si le store peut être recréé, par exemple au changement de compte.
- `persister.removeClient()` supprime le cache sauvegardé.

## 10. Tester avec un stockage en mémoire

Un stockage en mémoire rend le test indépendant du navigateur. Chaque test crée son propre stockage et son propre store.

```ts
const data = new Map<string, string>()

const testStorage = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => { data.set(key, value) },
  removeItem: (key: string) => { data.delete(key) },
}

const testPersister = createAsyncStoragePersister({ storage: testStorage, throttleTime: 0 })
```

Avec `throttleTime: 0`, l'écriture part tout de suite ; attendez une courte pause avant de relire le stockage.

## Assembler au démarrage

Le fichier suivant rassemble les pièces : le contrat, le store, le QueryClient, le persister et le démarrage. Il est compilé par `pnpm run docs:check`.

```ts [src/plugins/persistence.ts]
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister"
import { QueryClient } from "@tanstack/query-core"
import { persistQueryClient } from "@tanstack/react-query-persist-client"
import { apiProcedure, type ApiClient, createApiContract, createApiStore } from "../../index.ts"

export interface Todo {
  id: number
  text: string
  done: boolean
}

export const contract = createApiContract({
  todo: {
    getAll: apiProcedure<undefined, Todo[]>(),
    create: apiProcedure<{ text: string }, Todo>(),
  },
})

const apiStore = createApiStore(contract)

export const todoModel = apiStore.defineModel("todo", ({ api }) => ({ ...api }))

const DAY = 24 * 60 * 60 * 1000

// Le QueryClient du store : gcTime au moins égal à maxAge, sinon le cache restauré expire.
export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { gcTime: DAY } } })
}

// Le store utilise le QueryClient donné : le plugin doit recevoir ce même client.
export function createPersistedStore(client: ApiClient<typeof contract>, queryClient: QueryClient) {
  return apiStore.createStore(client, { todo: todoModel }, { queryClient })
}

// storage : window.localStorage dans le navigateur, undefined pour le rendu côté serveur.
export function createPersister(
  storage: Parameters<typeof createAsyncStoragePersister>[0]["storage"],
  throttleTime = 1000,
) {
  return createAsyncStoragePersister({ storage, throttleTime })
}

// À appeler avant le premier rendu. Renvoie la fonction qui arrête la sauvegarde.
export async function startPersistence(
  queryClient: QueryClient,
  persister: ReturnType<typeof createPersister>,
): Promise<() => void> {
  const [stopPersisting, restored] = persistQueryClient({
    queryClient,
    persister,
    maxAge: DAY,
    buster: "v1",
    dehydrateOptions: {
      shouldDehydrateQuery: (query) => query.queryKey[0] === "todo" && query.state.status === "success",
    },
  })
  await restored
  return stopPersisting
}
```

## Vérifié par des tests

Les tests suivants exécutent les règles de cette page avec un stockage en mémoire. Chaque affirmation (restauration, appel sans réseau, `buster`, filtre des requêtes) correspond à un test.

```ts [src/plugins/persistence.test.ts]
import assert from "node:assert/strict"
import { test } from "node:test"
import { persistQueryClientRestore } from "@tanstack/react-query-persist-client"
import { createApiClient, queryClientOf } from "../../index.ts"
import {
  contract,
  createPersistedStore,
  createPersister,
  createQueryClient,
  startPersistence,
} from "./persistence.ts"

const KEY = "REACT_QUERY_OFFLINE_CACHE"
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Un client qui compte les appels réseau de getAll.
function countingClient() {
  const calls = { network: 0 }
  const client = createApiClient(contract, () => ({
    todo: {
      getAll: async () => {
        calls.network += 1
        return [{ id: 1, text: "Read", done: false }]
      },
      create: async ({ text }) => ({ id: 2, text, done: false }),
    },
  }))
  return { client, calls }
}

// Un stockage en mémoire : rien ne touche le navigateur.
function memoryStorage() {
  const data = new Map<string, string>()
  return {
    data,
    storage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value)
      },
      removeItem: (key: string) => {
        data.delete(key)
      },
    },
  }
}

test("le store utilise le QueryClient qu'on lui donne", () => {
  const { client } = countingClient()
  const queryClient = createQueryClient()
  const store = createPersistedStore(client, queryClient)
  assert.equal(queryClientOf(store), queryClient)
  queryClient.clear()
})

test("après restauration, getCached et call rendent les données sans réseau", async () => {
  const { storage } = memoryStorage()
  const persister = createPersister(storage, 0)

  const first = countingClient()
  const qc1 = createQueryClient()
  const stop1 = await startPersistence(qc1, persister)
  await createPersistedStore(first.client, qc1).todo.getAll.fetch()
  await pause(20)
  stop1()
  qc1.clear()

  const second = countingClient()
  const qc2 = createQueryClient()
  const store2 = createPersistedStore(second.client, qc2)
  const stop2 = await startPersistence(qc2, persister)
  assert.deepEqual(store2.todo.getAll.getCached(), [{ id: 1, text: "Read", done: false }])
  assert.deepEqual(await store2.todo.getAll.call(), [{ id: 1, text: "Read", done: false }])
  assert.equal(second.calls.network, 0)

  await store2.todo.getAll.fetch()
  assert.equal(second.calls.network, 1)
  stop2()
  qc2.clear()
})

test("un autre buster supprime le cache sauvegardé", async () => {
  const { data, storage } = memoryStorage()
  const persister = createPersister(storage, 0)

  const qc1 = createQueryClient()
  const stop1 = await startPersistence(qc1, persister)
  await createPersistedStore(countingClient().client, qc1).todo.getAll.fetch()
  await pause(20)
  stop1()
  qc1.clear()
  assert.ok(data.has(KEY))

  // Le même persister, mais une restauration qui attend un autre buster.
  const qc2 = createQueryClient()
  await persistQueryClientRestore({ queryClient: qc2, persister, buster: "v2" })
  assert.equal(createPersistedStore(countingClient().client, qc2).todo.getAll.getCached(), undefined)
  assert.equal(data.has(KEY), false)
  qc2.clear()
})

test("seules les requêtes todo en succès sont sauvegardées", async () => {
  const { data, storage } = memoryStorage()
  const persister = createPersister(storage, 0)
  const qc = createQueryClient()
  const stop = await startPersistence(qc, persister)
  await createPersistedStore(countingClient().client, qc).todo.getAll.fetch()
  qc.setQueryData(["other"], { secret: true })
  await pause(20)
  stop()
  qc.clear()

  const saved = data.get(KEY) ?? ""
  assert.match(saved, /"todo"/)
  assert.doesNotMatch(saved, /secret/)
})
```

## Méthode pour un autre plugin

1. Lire la documentation du plugin, dans la version de `@tanstack/query-core` du projet.
2. Le brancher sur le `QueryClient` passé à `createStore`, jamais sur un second client.
3. Le démarrer avant le premier rendu, et garder sa fonction d'arrêt si le store peut disparaître.
4. Le tester avec un stockage ou un mock en mémoire, et un store neuf par test.

## Pour aller plus loin

- [Modèles : définir et assembler](/guide/models) : comment le store est construit.
- [Bonnes méthodes](/guide/best-practices) : lire avec `call()` ou `fetch()`.
