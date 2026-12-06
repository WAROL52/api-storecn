# Client

Le client exécute les appels. Il relie chaque procédure du contrat à une vraie fonction : un appel réseau, ou un mock.

## `createApiClient(contract, factory)`

Crée le client. La fabrique renvoie un objet qui a exactement la forme du contrat : un groupe par clé, et une fonction par procédure.

Chaque fonction prend l'entrée et renvoie une promesse de la sortie. Pour une procédure sans entrée, on passe `undefined` :

```ts
const todos = await client.todo.getAll(undefined)
```

À la création, `createApiClient` contrôle que chaque procédure existe. Si une manque, elle lève cette erreur (le message est celui du code) :

> api-storecn : la procédure « todo.delete » est absente du client

## `createApiSlice(group, factory)`

Quand le client est grand, on peut le découper par groupe. Chaque tranche est typée par son groupe, et `createApiClient` vérifie l'ensemble à la fin.

```ts [src/examples/client-slices.ts]
import { createApiClient, createApiSlice } from "../../index.ts"
import { contract } from "../api/contract.ts"

const todoSlice = createApiSlice(contract.todo, () => ({
  getAll: async () => [],
  create: async ({ text }) => ({ id: 1, text, done: false }),
  toggle: async ({ id }) => ({ id, text: "", done: true }),
  delete: async ({ id }) => ({ id }),
}))

export const client = createApiClient(contract, () => ({ todo: todoSlice }))
```

## Ce que le client ne fait pas

- Il ne met rien en cache. C'est le rôle du [store](/reference/store).
- Il ne valide pas les réponses. Si votre serveur répond avec une erreur, c'est à votre fonction de la lever, comme dans `readJson` du [premier store](/guide/first-store).

Suite : [le store](/reference/store).
