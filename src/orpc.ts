// Adaptateur oRPC. Seul fichier du paquet qui connaît oRPC, et seulement par ses types.
import type {
  AnyContractRouter,
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from "@orpc/contract"
import type { ApiProcedure } from "./contract.ts"

export type ApiContractFromOrpc<C extends AnyContractRouter> = {
  readonly [G in keyof C]: {
    readonly [P in keyof C[G]]: ApiProcedure<
      InferContractRouterInputs<C>[G & keyof InferContractRouterInputs<C>][P &
        keyof InferContractRouterInputs<C>[G & keyof InferContractRouterInputs<C>]],
      InferContractRouterOutputs<C>[G & keyof InferContractRouterOutputs<C>][P &
        keyof InferContractRouterOutputs<C>[G & keyof InferContractRouterOutputs<C>]]
    >
  }
}

// Contrat oRPC -> ApiContract. Valeur à l'exécution : une entrée vide par procédure.
export function convertOrpcContractToApiContract<const C extends AnyContractRouter>(
  contract: C,
): ApiContractFromOrpc<C> {
  const groups: [string, unknown][] = Object.entries(contract)
  const result: Record<string, Record<string, ApiProcedure>> = {}
  for (const [group, procedures] of groups) {
    if (!isRecord(procedures)) {
      throw new Error(`api-storecn : le groupe « ${group} » n'est pas un routeur oRPC`)
    }
    const groupResult: Record<string, ApiProcedure> = {}
    for (const [procedure, definition] of Object.entries(procedures)) {
      if (!isRecord(definition) || !("~orpc" in definition)) {
        throw new Error(`api-storecn : « ${group}.${procedure} » n'est pas une procédure oRPC`)
      }
      groupResult[procedure] = {}
    }
    result[group] = groupResult
  }
  // Le cast est le seul : le typage de C garantit la forme exposée.
  return result as ApiContractFromOrpc<C>
}

// Client oRPC -> ApiClient. Une procédure oRPC est déjà (input, options?) => Promise<output>.
export type ApiClientFromOrpc<T> = T extends (...args: infer A) => Promise<infer O>
  ? (input: A[0]) => Promise<O>
  : { readonly [K in keyof T]: ApiClientFromOrpc<T[K]> }

export function convertOrpcClientToApiClient<T>(client: T): ApiClientFromOrpc<T> {
  const untyped: unknown = client
  return untyped as ApiClientFromOrpc<T>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}
