// Adaptateur oRPC. Seul fichier du paquet qui connaît oRPC, par ses types et par la forme de ses erreurs.
import type {
  AnyContractRouter,
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from "@orpc/contract"
import type { ApiProcedure } from "./contract.ts"
import { ApiError, type ApiErrorMap } from "./errors.ts"

// Codes de errorMap au type : chaque code oRPC devient une erreur déclarée, sans donnée typée (les schémas viendront plus tard).
export type OrpcErrorsOf<P> = P extends { readonly "~orpc": { readonly errorMap: infer M } }
  ? { readonly [K in keyof M & string]: Record<never, never> }
  : Record<never, never>

// Un singleton oRPC est une procédure au niveau racine (la valeur porte `~orpc`),
// pas un groupe de procédures. Il n'est pas convertible en groupe api-store et
// reste appelé en client oRPC direct ; on l'exclut du contrat converti.
type IsOrpcProcedure<P> = P extends { readonly "~orpc": unknown } ? true : false

export type ApiContractFromOrpc<C extends AnyContractRouter> = {
  readonly [G in keyof C as IsOrpcProcedure<C[G]> extends true ? never : G]: {
    readonly [P in keyof C[G]]: ApiProcedure<
      InferContractRouterInputs<C>[G & keyof InferContractRouterInputs<C>][P &
        keyof InferContractRouterInputs<C>[G & keyof InferContractRouterInputs<C>]],
      InferContractRouterOutputs<C>[G & keyof InferContractRouterOutputs<C>][P &
        keyof InferContractRouterOutputs<C>[G & keyof InferContractRouterOutputs<C>]],
      OrpcErrorsOf<C[G][P]> & ApiErrorMap
    >
  }
}

// Contrat oRPC -> ApiContract. Valeur à l'exécution : une entrée par procédure, avec les codes de son errorMap.
// Les singletons top-level (procédure avec `~orpc`, ex. healthCheck/privateData)
// sont exclus : ce ne sont pas des groupes. Ils restent en client oRPC direct.
export function convertOrpcContractToApiContract<const C extends AnyContractRouter>(
  contract: C,
): ApiContractFromOrpc<C> {
  const groups: [string, unknown][] = Object.entries(contract)
  const result: Record<string, Record<string, ApiProcedure>> = {}
  for (const [group, procedures] of groups) {
    // Singleton top-level : la valeur est elle-même une procédure oRPC (`~orpc`).
    // On l'exclut (pas un groupe) plutôt que de la traiter comme un routeur.
    if (isRecord(procedures) && "~orpc" in procedures) continue
    // Un tableau est un objet mais pas un routeur nommable : le rejeter
    // explicitement (sinon il serait itéré comme un record vide/dégénéré).
    if (!isRecord(procedures) || Array.isArray(procedures)) {
      throw new Error(`api-storecn: group "${group}" is not an oRPC router`)
    }
    const groupResult: Record<string, ApiProcedure> = {}
    for (const [procedure, definition] of Object.entries(procedures)) {
      if (!isRecord(definition) || !("~orpc" in definition)) {
        throw new Error(`api-storecn: "${group}.${procedure}" is not an oRPC procedure`)
      }
      groupResult[procedure] = { "~errors": errorCodesOf(definition) }
    }
    result[group] = groupResult
  }
  // Le cast est le seul : le typage de C garantit la forme exposée.
  return result as ApiContractFromOrpc<C>
}

// Codes déclarés par oc.errors(...) : les clés de errorMap. errorMap peut être
// absent ou non-record sur certaines procédures -> [] (pas de codes déclarés).
// Une meta ~orpc absente/invalide est une erreur claire.
function errorCodesOf(definition: Record<string, unknown>): string[] {
  const meta = definition["~orpc"]
  if (!isRecord(meta)) {
    throw new Error("api-storecn: oRPC procedure metadata is missing or invalid")
  }
  const errorMap = (meta as Record<string, unknown>)["errorMap"]
  if (!isRecord(errorMap)) return []
  return Object.keys(errorMap)
}

// Client oRPC -> ApiClient. Une procédure oRPC est déjà (input, options?) => Promise<output>.
export type ApiClientFromOrpc<T> = T extends (...args: infer A) => Promise<infer O>
  ? (input: A[0]) => Promise<O>
  : { readonly [K in keyof T]: ApiClientFromOrpc<T[K]> }

// Les appels passent par un proxy : une ORPCError levée devient une ApiError
// de même code et données. Un throw synchrone est rejeté de la même façon
// (les procédures oRPC renvoient des Promises) ; une valeur non-Promise
// retournée telle quelle passe inchangée.
export function convertOrpcClientToApiClient<T>(client: T): ApiClientFromOrpc<T> {
  return wrapNode(client) as ApiClientFromOrpc<T>
}

function wrapNode(node: unknown): unknown {
  if (!isObjectLike(node)) return node
  return new Proxy(node, {
    get: (target, key) => wrapNode(Reflect.get(target, key)),
    apply: (target, thisArg, args: unknown[]) => {
      const fn: unknown = target
      try {
        const result: unknown = Reflect.apply(fn as (...a: unknown[]) => unknown, thisArg, args)
        return result instanceof Promise
          ? result.catch((error: unknown) => {
              throw toApiError(error)
            })
          : result
      } catch (error) {
        return Promise.reject(toApiError(error))
      }
    },
  })
}

interface OrpcErrorLike extends Error {
  readonly code: string
  readonly data: unknown
}

function isOrpcError(error: unknown): error is OrpcErrorLike {
  return (
    error instanceof Error &&
    typeof Reflect.get(error, "code") === "string" &&
    typeof Reflect.get(error, "defined") === "boolean"
  )
}

function toApiError(error: unknown): unknown {
  if (!isOrpcError(error)) return error
  return new ApiError(error.code, {
    message: error.message,
    data: error.data,
    cause: error.cause,
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isObjectLike(value: unknown): value is Record<string, unknown> {
  return (typeof value === "object" || typeof value === "function") && value !== null
}
