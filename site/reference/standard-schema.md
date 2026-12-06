# Standard Schema

api-storecn accepte tout schéma qui suit la spécification [Standard Schema](https://standardschema.dev/) : Zod, Valibot, ArkType et les autres. Vous les écrivez dans le contrat avec la même syntaxe qu'oRPC : `.input`, `.output` et `.errors`.

Aucun paquet n'est à ajouter au cœur. Il suffit d'installer le validateur de votre choix.

## Déclarer un appel avec des schémas

```ts [src/examples/standard-schema-contract.ts]
import { z } from "zod"
import { type ApiClient, apiProcedure, createApiContract } from "../../index.ts"

export const userContract = createApiContract({
  user: {
    create: apiProcedure()
      .input(z.object({ name: z.string(), age: z.number().int().min(0) }))
      .output(z.object({ id: z.number().int().min(0), name: z.string(), age: z.number().int().min(0) }))
      .errors({
        NAME_TAKEN: { data: z.object({ suggestion: z.string() }) },
        FORBIDDEN: {},
      }),
  },
})

export type UserClient = ApiClient<typeof userContract>
```

| Méthode | Ce qu'elle déclare |
| --- | --- |
| `.input(schema)` | L'entrée de l'appel. L'argument de `client.user.create(...)` doit correspondre au schéma. |
| `.output(schema)` | La sortie de l'appel. C'est le type de `result.data`. |
| `.errors({ CODE: { data } })` | Les erreurs déclarées. `data` est un schéma, ou absent si l'erreur n'a pas de données. |

Chaque méthode renvoie une nouvelle procédure. L'ordre n'a pas d'importance : `.errors` avant `.output` marche aussi.

Les trois méthodes sont facultatives. Sans elles, `apiProcedure<Entrée, Sortie>()` reste valable.

## Utiliser le client

Le type vient du schéma. Vous n'écrivez rien à la main.

```ts [src/examples/standard-schema-usage.ts]
import { safe } from "../../index.ts"
import type { UserClient } from "./standard-schema-contract.ts"

// Le type de l'entrée et celui de la sortie viennent des schémas du contrat.
export async function createUser(client: UserClient): Promise<string> {
  const result = await safe(client.user.create({ name: "Ada", age: 36 }))
  if (result.error === null) return `Créé : ${result.data.name}`
  if (result.isDefined && result.error.code === "NAME_TAKEN") {
    return `Essayez ${result.error.data.suggestion}`
  }
  return "Erreur inconnue"
}
```

- `client.user.create({ name: 1 })` ne compile pas : `name` doit être une chaîne.
- `result.data` a le type de la sortie ; `result.error.data.suggestion` a le type de `NAME_TAKEN`.

## Autres bibliothèques

Valibot, ArkType et les autres s'écrivent de la même façon :

```ts
import * as v from "valibot"

const create = apiProcedure().input(v.object({ name: v.string() }))
```

## Ce qui est vérifié, et ce qui ne l'est pas

::: warning Les schémas servent aux types, pas encore à valider
À la compilation, les types sont déduits des schémas. À l'exécution, api-storecn garde les schémas dans le contrat, mais **ne les appelle pas** : une donnée qui ne respecte pas le schéma passe. La validation reste celle de votre serveur. Un serveur oRPC valide avec ses propres schémas.
:::

- **Entrée et sortie** : typées à la compilation, non validées à l'exécution.
- **Données d'erreur** : typées à la compilation, non validées à l'exécution. Ne mettez pas d'information sensible dans `data`.
- **Contrat oRPC** : `convertOrpcContractToApiContract` reprend les types et les codes d'erreur, pas les schémas. Voir [l'adaptateur oRPC](/reference/orpc-adapter).

## Standard JSON Schema

[Standard JSON Schema](https://standardschema.dev/json-schema) permet de convertir un schéma en JSON Schema. api-storecn ne fait pas cette conversion pour l'instant : c'est hors de la v1. Le contrat garde déjà les schémas, donc cette conversion pourra s'ajouter sans changer vos déclarations.

## Voir aussi

- [Contrat](/reference/contract) : `apiProcedure`, les types.
- [Erreurs](/reference/errors) : `.errors` et `safe`.
- [Décision 0004](https://github.com/WAROL52/api-storecn/blob/develop/docs/adr/0004-standard-schema-dans-le-contrat.md).
