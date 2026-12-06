# Modèle

Un modèle décrit ce que le store expose pour un groupe. Il est créé avec `defineModel` et prend la forme d'une fabrique : elle reçoit un contexte, et renvoie l'objet que les composants liront.

Pour définir plusieurs modèles et les assembler dans un store, voir le guide [Modèles](/guide/models).

## `defineModel(group, factory)`

```ts
const todoModel = apiStore.defineModel("todo", (context) => ({ ...context.api }))
```

Le groupe doit exister dans le contrat. Sinon, `defineModel` lève une erreur, et TypeScript la signale aussi.

## Le contexte

La fabrique reçoit quatre éléments :

| Élément | Rôle |
| --- | --- |
| `api` | Un endpoint par procédure du groupe. C'est là que vivent `call`, `mutate`, `fetch`. |
| `createEndpoint` | Crée un endpoint propre au modèle : une fonction maison, ou une [vue dérivée](/reference/derived-view). |
| `createState` | Crée un état local : une valeur qui peut changer, et que les composants observent. |
| `createTempId` | Renvoie un identifiant provisoire, négatif, pour une ligne ajoutée avant la réponse du serveur. |

`createTempId` compte à part dans chaque store. Un id négatif ne peut jamais venir du serveur, donc on le reconnaît tout de suite.

## Les méthodes d'un endpoint

Chaque endpoint d'une procédure a les mêmes méthodes.

| Méthode | Rôle |
| --- | --- |
| `call(...)` | Lit : le cache d'abord, le réseau si rien n'est en cache. |
| `fetch(...)` | Lit : toujours le réseau, et met le cache à jour. |
| `mutate(...)` | Écrit : applique les mises à jour optimistes configurées, appelle le serveur, puis recharge le groupe. |
| `getCached(...)` | Lit le cache, sans appel. |
| `setData(input, value)` | Écrit directement dans le cache. |
| `invalidate(...)` | Marque le cache comme périmé. |
| `cancel(...)` | Annule les requêtes en cours pour ce cache. |
| `queryKey(input)` | La clé de cache, utile pour TanStack Query. |
| `queryOptions(...)` | Les options pour `useQuery`. |
| `mutationOptions(...)` | Les options pour `useMutation`. |
| `customize(config)` | Renvoie une copie avec une autre configuration (optimistes, invalidations). |

Pour une procédure avec une entrée, on passe un objet `{ input }` :

```ts
await store.todo.toggle.mutate({ input: { id: 3 } })
```

## Mise à jour optimiste

Une écriture est lente : le réseau prend du temps. Une mise à jour **optimiste** modifie le cache tout de suite, comme si le serveur avait répondu. Si l'écriture échoue et qu'aucune autre n'est en cours, le cache revient à son état d'avant.

Le paquet fournit trois verbes, à utiliser dans `optimistic` :

- `on.<procedure>.append(factory)` : ajoute un élément à la fin de la liste.
- `on.<procedure>.update(match, change)` : modifie les éléments qui correspondent.
- `on.<procedure>.remove(match)` : retire les éléments qui correspondent.

Pour le critère, `selector.matchKey("id")` compare un champ entre l'élément et les variables de l'écriture.

```ts [src/examples/model-complete.ts]
import { createApiStore } from "../../index.ts"
import { contract } from "../api/contract.ts"

const apiStore = createApiStore(contract)

export const todoModel = apiStore.defineModel(
  "todo",
  ({ api, createEndpoint, createState, createTempId }) => {
    // Custom endpoint: runs the function on each call, then keeps the last result in the cache.
    const openCount = createEndpoint<undefined, number>("openCount", async () => {
      const todos = await api.getAll.call()
      return todos.filter((todo) => !todo.done).length
    })

    return {
      ...api,
      openCount,
      filter: createState<"all" | "open">("all"),
      // Optimistic add: the row appears at once, with a temporary id.
      create: api.create.customize({
        optimistic: (on) => [
          on.getAll.append(({ text }) => ({ id: createTempId(), text, done: false })),
        ],
      }),
      // Optimistic delete: the row disappears at once.
      delete: api.delete.customize({
        optimistic: (on, { selector }) => [on.getAll.remove(selector.matchKey("id"))],
      }),
    }
  },
)
```

## Invalidation

Quand la dernière écriture en cours d'un groupe se termine, succès ou échec, le paquet marque les listes du groupe comme périmées. Pour changer ce comportement :

- `invalidates: [key]` : ne recharge que les clés données.
- `invalidates: []` : ne recharge rien.

```ts
const withoutRefetch = api.delete.customize({ invalidates: [] })
```

Suite : [la vue dérivée](/reference/derived-view).
