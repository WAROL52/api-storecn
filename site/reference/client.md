# Client

Le client exécute les appels. Il relie chaque procédure du contrat à une vraie fonction : un appel réseau, ou un mock.

## `createApiClient(contrat, fabrique)`

Crée le client. La fabrique renvoie un objet qui a exactement la forme du contrat : un groupe par clé, et une fonction par procédure.

Chaque fonction prend l'entrée et renvoie une promesse de la sortie. Pour une procédure sans entrée, on passe `undefined` :

```ts
const todos = await client.todo.getAll(undefined)
```

À la création, `createApiClient` contrôle que chaque procédure existe. Si une manque, elle lève cette erreur :

> api-storecn : la procédure « todo.delete » est absente du client

## `createApiSlice(groupe, fabrique)`

Quand le client est grand, on peut le découper par groupe. Chaque tranche est typée par son groupe, et `createApiClient` vérifie l'ensemble à la fin.

```ts [src/exemples/client-tranches.ts]
import { createApiClient, createApiSlice } from "../../index.ts"
import { contrat } from "../api/contrat.ts"

const todoTranche = createApiSlice(contrat.todo, () => ({
  getAll: async () => [],
  create: async ({ text }) => ({ id: 1, text, done: false }),
  toggle: async ({ id }) => ({ id, text: "", done: true }),
  delete: async ({ id }) => ({ id }),
}))

export const client = createApiClient(contrat, () => ({ todo: todoTranche }))
```

## Ce que le client ne fait pas

- Il ne met rien en cache. C'est le rôle du [store](/reference/store).
- Il ne gère pas les erreurs HTTP. Si votre serveur répond avec une erreur, c'est à votre fonction de la lever.

Suite : [le store](/reference/store).
