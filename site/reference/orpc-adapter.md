# Adaptateur oRPC

Si votre API est écrite avec [oRPC](https://orpc.dev), l'adaptateur transforme votre contrat oRPC en contrat api-storecn, et votre client oRPC en client api-storecn. Le store n'a alors pas besoin de savoir qu'oRPC existe.

Le fichier s'appelle `orpc.ts`. Il est fourni par le paquet optionnel `api-storecn-orpc`.

## Les deux fonctions

- `convertOrpcContractToApiContract(orpcContract)` : renvoie un contrat api-storecn, à partir d'un routeur de contrat oRPC.
- `convertOrpcClientToApiClient(orpcClient)` : renvoie un client api-storecn, à partir du client oRPC.

À l'exécution, la première vérifie la forme : chaque entrée d'un groupe doit être une procédure oRPC, sinon elle lève une erreur. Les types, eux, viennent directement de votre contrat oRPC.

Un **singleton** top-level (une procédure oRPC posée à la racine du contrat, comme `healthCheck` ou `privateData`) n'est pas un groupe : il est exclu du contrat converti (runtime et type) et reste appelé avec le client oRPC direct. Un contrat mixte (groupes + singletons) se convertit donc normalement.

## Exemple

L'exemple ci-dessous sert un routeur en mémoire, comme les tests du paquet. Dans une vraie application, votre client oRPC est celui que vous créez avec `@orpc/client` : l'adaptateur ne change pas.

```ts [src/examples/orpc-adapter.ts]
import { oc } from "@orpc/contract"
import { createRouterClient, implement } from "@orpc/server"
import { z } from "zod"
import { createApiClient, createApiStore } from "../../index.ts"
import { convertOrpcClientToApiClient, convertOrpcContractToApiContract } from "../../orpc.ts"

const todoSchema = z.object({ id: z.number(), text: z.string(), done: z.boolean() })

const orpcContract = {
  todo: {
    getAll: oc.output(z.array(todoSchema)),
    create: oc.input(z.object({ text: z.string().min(1) })).output(todoSchema),
  },
}

// api-storecn contract, built from the oRPC contract.
export const contract = convertOrpcContractToApiContract(orpcContract)

const os = implement(orpcContract)
const router = os.router({
  todo: {
    getAll: os.todo.getAll.handler(() => []),
    create: os.todo.create.handler(({ input }) => ({ id: 1, text: input.text, done: false })),
  },
})

// api-storecn client, built from the oRPC client.
const client = createRouterClient(router)
export const apiClient = createApiClient(contract, () => convertOrpcClientToApiClient(client))

const apiStore = createApiStore(contract)
const todoModel = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
export const store = apiStore.createStore(apiClient, { todo: todoModel })
```

## La validation

La validation Zod reste dans oRPC. Si une écriture est refusée (par exemple un texte vide), l'erreur remonte jusqu'à l'appelant de `mutate`, comme pour n'importe quel appel.

Retour : [référence du store](/reference/store).
