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

Un seul fichier démarre la persistance. L'application l'appelle avant le premier rendu.

```ts
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister"
import { QueryClient } from "@tanstack/query-core"
import { persistQueryClient } from "@tanstack/react-query-persist-client"
import { type ApiClient } from "../../index.ts"
import { apiStore, todoModel } from "./store.ts"
import { contract } from "./contract.ts"

const DAY = 24 * 60 * 60 * 1000

export const queryClient = new QueryClient({
  defaultOptions: { queries: { gcTime: DAY } },
})

export const persister = createAsyncStoragePersister({
  storage: typeof window === "undefined" ? undefined : window.localStorage,
  throttleTime: 1000,
})

export function createPersistedStore(client: ApiClient<typeof contract>) {
  return apiStore.createStore(client, { todo: todoModel }, { queryClient })
}

// À appeler avant createRoot(...).render(...). Renvoie la fonction d'arrêt.
export async function startPersistence(): Promise<() => void> {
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

## Méthode pour un autre plugin

1. Lire la documentation du plugin, dans la version de `@tanstack/query-core` du projet.
2. Le brancher sur le `QueryClient` passé à `createStore`, jamais sur un second client.
3. Le démarrer avant le premier rendu, et garder sa fonction d'arrêt si le store peut disparaître.
4. Le tester avec un stockage ou un mock en mémoire, et un store neuf par test.

## Pour aller plus loin

- [Modèles : définir et assembler](/guide/models) : comment le store est construit.
- [Bonnes méthodes](/guide/best-practices) : lire avec `call()` ou `fetch()`.
