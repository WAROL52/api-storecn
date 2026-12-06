// Contrat : forme et types des procédures. Valeur à l'exécution, sans code serveur.
import type { ApiCall, ApiErrorMap, NoErrors } from "./errors.ts"

// Une procédure ne dit pas si elle lit ou écrit : l'appelant choisit call (lecture) ou mutate (écriture).
export interface ApiProcedure<
  TInput = unknown,
  TOutput = unknown,
  TErrors extends ApiErrorMap = NoErrors,
> {
  // Types seulement : apiProcedure ne garde ni entrée ni sortie à l'exécution.
  readonly "~types"?: { readonly input: TInput; readonly output: TOutput; readonly errors: TErrors }
  // Codes des erreurs déclarées : les seuls qui deviennent « déclarée » à l'exécution.
  readonly "~errors": readonly string[]
}

// Procédure avant ou après .errors(...). Chaque appel renvoie une nouvelle procédure.
export interface ApiProcedureBuilder<TInput, TOutput, TErrors extends ApiErrorMap>
  extends ApiProcedure<TInput, TOutput, TErrors> {
  errors<const E extends ApiErrorMap>(declared: E): ApiProcedureBuilder<TInput, TOutput, E>
}

export type ApiGroup = Readonly<Record<string, ApiProcedure>>
export type ApiContract = Readonly<Record<string, ApiGroup>>

// Procédure du contrat, sans kind : lecture et écriture passent par les mêmes endpoints.
export function apiProcedure<TInput, TOutput>(): ApiProcedureBuilder<TInput, TOutput, NoErrors> {
  return procedureWithErrors<TInput, TOutput, NoErrors>([])
}

function procedureWithErrors<TInput, TOutput, TErrors extends ApiErrorMap>(
  codes: readonly string[],
): ApiProcedureBuilder<TInput, TOutput, TErrors> {
  return {
    "~errors": Object.freeze([...codes]),
    errors<const E extends ApiErrorMap>(declared: E): ApiProcedureBuilder<TInput, TOutput, E> {
      return procedureWithErrors<TInput, TOutput, E>(Object.keys(declared))
    },
  }
}

export function createApiContract<const C extends ApiContract>(contract: C): C {
  return contract
}

export type ProcedureFn<P> =
  P extends ApiProcedure<infer I, infer O, infer E extends ApiErrorMap>
    ? (input: I) => ApiCall<O, E>
    : never

export type ApiGroupClient<G extends ApiGroup> = { readonly [K in keyof G]: ProcedureFn<G[K]> }
export type ApiClient<C extends ApiContract> = { readonly [K in keyof C]: ApiGroupClient<C[K]> }

// Typage seul : la vérification à l'exécution se fait dans createApiClient.
export function createApiSlice<G extends ApiGroup>(
  _group: G,
  factory: () => ApiGroupClient<G>,
): ApiGroupClient<G> {
  return factory()
}

// Vérifie que le client fournit chaque procédure du contrat.
export function createApiClient<C extends ApiContract>(
  contract: C,
  factory: () => ApiClient<C>,
): ApiClient<C> {
  const client = factory()
  for (const [group, groupContract] of Object.entries(contract)) {
    for (const procedure of Object.keys(groupContract)) resolveProcedure(client, group, procedure)
  }
  return client
}

// Appel d'une procédure du client. Lève une erreur si elle manque.
export function resolveProcedure(
  client: unknown,
  group: string,
  procedure: string,
): (input: unknown) => Promise<unknown> {
  const groupClient: unknown = isObjectLike(client) ? client[group] : undefined
  // Un groupe oRPC réel est une fonction (proxy) : il faut accepter objets et fonctions.
  const fn: unknown = isObjectLike(groupClient) ? groupClient[procedure] : undefined
  if (typeof fn !== "function") {
    throw new Error(`api-storecn: procedure "${group}.${procedure}" is missing from the client`)
  }
  return (input) => Reflect.apply(fn, groupClient, [input])
}

function isObjectLike(value: unknown): value is Record<string, unknown> {
  return (typeof value === "object" || typeof value === "function") && value !== null
}
