# Erreurs

Une procédure déclare ses erreurs. Le client les reçoit typées : vous savez quel code a été levé et quelles données il porte.

## Déclarer les erreurs

`.errors` se chaîne après `apiProcedure`, comme dans oRPC. Chaque clé est un code ; sa valeur `data` est un schéma [Standard Schema](/reference/standard-schema) qui décrit les données de l'erreur, ou est vide.

```ts [src/examples/errors-reference.ts]
import { z } from "zod"
import { type ApiClient, apiProcedure, createApiContract, safe } from "../../index.ts"

export const todoContract = createApiContract({
  todo: {
    create: apiProcedure()
      .input(z.object({ text: z.string() }))
      .output(z.object({ id: z.number() }))
      .errors({
        RATE_LIMITED: { data: z.object({ retryAfter: z.number() }) },
        UNAUTHORIZED: {},
      }),
  },
})

export type TodoClient = ApiClient<typeof todoContract>

// Renvoie le délai d'attente si l'appel est limité, sinon null.
export async function retryDelay(client: TodoClient): Promise<number | null> {
  const result = await safe(client.todo.create({ text: "Acheter du pain" }))
  if (result.isDefined && result.error.code === "RATE_LIMITED") {
    return result.error.data.retryAfter
  }
  return null
}
```

::: warning Types seulement
Le schéma de `data` sert au type de `error.data`. Rien ne le valide à l'exécution. Ne mettez pas d'information sensible dans `data` : elle peut être exposée.
:::

Sans schéma, `data: apiErrorData<{ retryAfter: number }>()` donne le même type. Le schéma est la syntaxe à privilégier.

## `safe` : ne jamais lever

`safe(appel)` attend l'appel et ne lève jamais. Il renvoie le résultat sous deux formes :

- le tuple `[error, data, isDefined]` ;
- l'objet `{ error, data, isDefined }`.

En cas de succès, `error` vaut `null`. En cas d'erreur, `data` vaut `undefined`.

```ts
const [error, data, isDefined] = await safe(client.todo.create({ text: "Lait" }))
const { error: err, isDefined: declared } = await safe(client.todo.create({ text: "Lait" }))
```

## `isDefinedError`

`isDefinedError(error)` est vrai pour une erreur déclarée. Il affine le type de `error`, et le code permet ensuite de lire les données.

```ts
import { isDefinedError } from "../../index.ts"

if (isDefinedError(error) && error.code === "RATE_LIMITED") {
  console.log(error.data.retryAfter)
}
```

## Erreur déclarée et erreur inconnue

- **Déclarée** : son code figure dans `.errors` de la procédure. Elle est `defined`.
- **Inconnue** : tout le reste. Un code absent du contrat, ou une erreur ordinaire.

## `ApiError`

`ApiError` a les mêmes champs qu'`ORPCError` : `code`, `message`, `data`, `defined`, `cause`. Il n'a pas de `status` : c'est l'affaire de l'adaptateur HTTP.

`defined` est en lecture seule. Seul le module d'erreurs le pose, quand le code figure dans le contrat. On ne peut pas le passer au constructeur.

Dans un mock, levez-la vous-même :

```ts
throw new ApiError("RATE_LIMITED", { data: { retryAfter: 60 } })
```

Le compilateur ne vérifie pas que le code est déclaré. Un test du mock doit le couvrir.

## Avec oRPC

`convertOrpcContractToApiContract` lit les codes de `errorMap`. `convertOrpcClientToApiClient` transforme chaque `ORPCError` en `ApiError` avec le même code, le même message, les mêmes données et la même cause. Il ne copie pas `defined` : le marquage est décidé par le contrat au seam du Store. Les données des erreurs oRPC ne sont pas typées : les schémas de `errorMap` ne sont pas recopiés dans le contrat.

Voir [l'adaptateur oRPC](/reference/orpc-adapter) et [l'ADR 0003](https://github.com/WAROL52/api-storecn/blob/develop/docs/adr/0003-erreurs-au-format-orpc.md).

Suite : [le client](/reference/client).
