# Contrat

Le contrat décrit la forme de l'API. Il ne contient aucun code : c'est une valeur TypeScript qui sert de référence aux autres pièces.

## Les fonctions

### `apiProcedure<Input, Output>()`

Déclare un appel. Le premier paramètre de type est l'entrée, le second la sortie. Pour un appel sans entrée, mettez `undefined`.

```ts
apiProcedure<undefined, Todo[]>()   // list the todos, no input
apiProcedure<{ id: number }, Todo>() // read one todo by its id
```

::: warning Types seulement
`apiProcedure` ne garde ni l'entrée ni la sortie à l'exécution. Elle ne valide rien. La validation reste celle de votre serveur.
:::

### `createApiContract(object)`

Assemble les groupes. Elle renvoie le même objet, mais avec les types précis : c'est ce qui permet à TypeScript de connaître chaque appel.

## Les types

| Type | Ce qu'il désigne |
| --- | --- |
| `ApiContract` | Le contrat entier : un objet de groupes. |
| `ApiGroup` | Un groupe : un objet d'appels. |
| `ApiProcedure<I, O>` | Un appel, avec son entrée `I` et sa sortie `O`. |
| `ApiClient<C>` | Le client d'un contrat `C`, déduit du contrat. |
| `ApiGroupClient<G>` | Le client d'un seul groupe. |

## Exemple

Le type du client se déduit du contrat : vous n'avez rien à recopier.

```ts [src/examples/contract-reference.ts]
import { type ApiClient, apiProcedure, createApiContract } from "../../index.ts"

interface CartLine {
  product: string
  quantity: number
}

export const cartContract = createApiContract({
  cart: {
    list: apiProcedure<undefined, CartLine[]>(),
    add: apiProcedure<CartLine, void>(),
  },
  account: {
    me: apiProcedure<undefined, { name: string }>(),
  },
})

// The client type is derived from the contract.
export type CartClient = ApiClient<typeof cartContract>
```

## Règles

- Un groupe a un nom, par exemple `todo`. Un nom de procédure ne peut pas être répété dans un même groupe.
- Une procédure ne dit pas si elle lit ou écrit. Le choix se fait à l'appel : `call` ou `fetch` pour lire, `mutate` pour écrire. Voir le [store](/reference/store).
- Nommez les procédures par un verbe anglais, comme `getAll` ou `create`. Voir [les bonnes méthodes](/guide/best-practices).

Les erreurs déclarées se décrivent dans [la page Erreurs](/reference/errors).

Suite : [le client](/reference/client).
