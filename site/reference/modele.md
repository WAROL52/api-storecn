# Modèle

Un modèle décrit ce que le store expose pour un groupe. Il est créé avec `defineModel` et prend la forme d'une fabrique : elle reçoit un contexte, et renvoie l'objet que les composants liront.

## `defineModel(groupe, fabrique)`

```ts
const todoModele = apiStore.defineModel("todo", (contexte) => ({ ...contexte.api }))
```

Le groupe doit exister dans le contrat. Sinon, `defineModel` lève une erreur, et TypeScript la signale aussi.

## Le contexte

La fabrique reçoit quatre éléments :

| Élément | Rôle |
| --- | --- |
| `api` | Un endpoint par procédure du groupe. C'est là que vivent `call`, `mutate`, `fetch`. |
| `createEndpoint` | Crée un endpoint propre au modèle : une fonction maison, ou une [vue dérivée](/reference/vue-derivee). |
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
| `setData(entree, valeur)` | Écrit directement dans le cache. |
| `invalidate(...)` | Marque le cache comme périmé. |
| `cancel(...)` | Annule les requêtes en cours pour ce cache. |
| `queryKey(entree)` | La clé de cache, utile pour TanStack Query. |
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

- `on.<procedure>.append(fabrique)` : ajoute un élément à la fin de la liste.
- `on.<procedure>.update(critere, mise)` : modifie les éléments qui correspondent.
- `on.<procedure>.remove(critere)` : retire les éléments qui correspondent.

Pour le critère, `selector.matchKey("id")` compare un champ entre l'élément et les variables de l'écriture.

```ts [src/exemples/modele-complet.ts]
import { createApiStore } from "../../index.ts"
import { contrat } from "../api/contrat.ts"

const apiStore = createApiStore(contrat)

export const todoModele = apiStore.defineModel(
  "todo",
  ({ api, createEndpoint, createState, createTempId }) => {
    // Endpoint maison : appelle la fonction à chaque fois, puis garde le dernier résultat.
    const compteOuvertes = createEndpoint<undefined, number>("compteOuvertes", async () => {
      const todos = await api.getAll.call()
      return todos.filter((todo) => !todo.done).length
    })

    return {
      ...api,
      compteOuvertes,
      filtre: createState<"tous" | "ouvertes">("tous"),
      // Ajout optimiste : la ligne apparaît tout de suite, avec un id provisoire.
      create: api.create.customize({
        optimistic: (on) => [
          on.getAll.append(({ text }) => ({ id: createTempId(), text, done: false })),
        ],
      }),
      // Suppression optimiste : la ligne disparaît tout de suite.
      delete: api.delete.customize({
        optimistic: (on, { selector }) => [on.getAll.remove(selector.matchKey("id"))],
      }),
    }
  },
)
```

## Invalidation

Quand la dernière écriture en cours d'un groupe se termine, succès ou échec, le paquet marque les listes du groupe comme périmées. Pour changer ce comportement :

- `invalidates: [clé]` : ne recharge que les clés données.
- `invalidates: []` : ne recharge rien.

```ts
const sansRechargement = api.delete.customize({ invalidates: [] })
```

Suite : [la vue dérivée](/reference/vue-derivee).
