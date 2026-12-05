# Vue dérivée

Une vue dérivée transforme le résultat d'un endpoint parent. Elle ne fait pas d'appel réseau de son côté : elle lit le cache du parent, et applique une fonction `select`.

## `createEndpoint(parent, { select })`

```ts [src/exemples/vue-derivee.ts]
import { createApiStore } from "../../index.ts"
import { contrat } from "../api/contrat.ts"
import { creerMock } from "../api/mock.ts"

const apiStore = createApiStore(contrat)

const todoModele = apiStore.defineModel("todo", ({ api, createEndpoint }) => ({
  ...api,
  // Même clé de cache que getAll : aucun appel réseau de plus.
  ouvertes: createEndpoint(api.getAll, {
    select: (todos) => todos.filter((todo) => !todo.done),
  }),
  nombreOuvertes: createEndpoint(api.getAll, {
    select: (todos) => todos.filter((todo) => !todo.done).length,
  }),
}))

export const store = apiStore.createStore(
  creerMock([{ id: 1, text: "Lire", done: false }]),
  { todo: todoModele },
)
```

## Comportement

- `getCached()` lit le cache du parent, puis applique `select`. Si le parent n'a rien en cache, il rend `undefined`.
- `call()` appelle le parent. Si le cache du parent est vide, le réseau est appelé par le parent, pas par la vue.
- `queryOptions()` porte la même clé que le parent, et ajoute `select`.
- Une vue dérivée n'a pas de `fetch`, `mutate`, `setData` ni `invalidate`. Les écritures se font sur le parent.
- L'objet est gelé : on ne peut pas lui ajouter de méthode après coup.

Quand le parent est mis à jour (par `setData`, `fetch` ou une écriture), la vue reflète le nouveau cache sans rien recalculer à la main.

## Quand l'utiliser

Pour une liste filtrée, un compte, une somme : tout ce qui se calcule à partir d'une liste déjà chargée. Si le calcul demande un autre appel réseau, ce n'est pas une vue : utilisez `createEndpoint(nom, fonction)` comme dans le [modèle](/reference/modele).

Suite : [l'adaptateur oRPC](/reference/adaptateur-orpc).
