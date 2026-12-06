// Contrat : forme et types des procédures. Valeur à l'exécution, sans code serveur.
import type { ApiCall, ApiErrorMap, NoErrors } from "./errors.ts"

// Standard Schema (https://standardschema.dev) : l'interface de la spécification, recopiée ici.
// Aucun paquet à l'exécution : zod, valibot, arktype… l'implémentent déjà.
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": StandardSchemaProps<Input, Output>
}

export interface StandardSchemaProps<Input = unknown, Output = Input> {
  readonly version: 1
  readonly vendor: string
  readonly validate: (value: unknown) => StandardResult<Output> | Promise<StandardResult<Output>>
  readonly types?: StandardTypes<Input, Output> | undefined
}

export type StandardResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: readonly StandardIssue[] }

export interface StandardIssue {
  readonly message: string
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined
}

export interface StandardTypes<Input = unknown, Output = Input> {
  readonly input: Input
  readonly output: Output
}

// Type d'entrée d'un schéma : ce que l'appelant envoie.
export type InferInput<S extends StandardSchemaV1> = NonNullable<S["~standard"]["types"]>["input"]

// Type de sortie d'un schéma : ce que le client reçoit.
export type InferOutput<S extends StandardSchemaV1> = NonNullable<S["~standard"]["types"]>["output"]

// Une procédure ne dit pas si elle lit ou écrit : l'appelant choisit call (lecture) ou mutate (écriture).
export interface ApiProcedure<
  TInput = unknown,
  TOutput = unknown,
  TErrors extends ApiErrorMap = NoErrors,
> {
  // Types seulement : les types viennent des schémas ou des paramètres de apiProcedure.
  readonly "~types"?: { readonly input: TInput; readonly output: TOutput; readonly errors: TErrors }
  // Codes des erreurs déclarées : les seuls qui deviennent « déclarée » à l'exécution.
  readonly "~errors": readonly string[]
  // Schémas gardés à l'exécution, absents si non déclarés. Rien ne les utilise encore pour valider.
  readonly "~input"?: StandardSchemaV1 | undefined
  readonly "~output"?: StandardSchemaV1 | undefined
  readonly "~errorMap"?: ApiErrorMap | undefined
}

// Procédure avant ou après .input, .output ou .errors. Chaque appel renvoie une nouvelle procédure.
export interface ApiProcedureBuilder<TInput, TOutput, TErrors extends ApiErrorMap>
  extends ApiProcedure<TInput, TOutput, TErrors> {
  input<S extends StandardSchemaV1>(schema: S): ApiProcedureBuilder<InferInput<S>, TOutput, TErrors>
  output<S extends StandardSchemaV1>(
    schema: S,
  ): ApiProcedureBuilder<TInput, InferOutput<S>, TErrors>
  errors<const E extends ApiErrorMap>(declared: E): ApiProcedureBuilder<TInput, TOutput, E>
}

export type ApiGroup = Readonly<Record<string, ApiProcedure>>
export type ApiContract = Readonly<Record<string, ApiGroup>>

// Procédure du contrat, sans kind : lecture et écriture passent par les mêmes endpoints.
// Sans schéma, les types viennent des paramètres ; avec .input, .output ou .errors, des schémas.
export function apiProcedure<TInput, TOutput>(): ApiProcedureBuilder<TInput, TOutput, NoErrors> {
  return procedureWith<TInput, TOutput, NoErrors>({ codes: [] })
}

interface ProcedureSpec {
  readonly codes: readonly string[]
  readonly input?: StandardSchemaV1
  readonly output?: StandardSchemaV1
  readonly errorMap?: ApiErrorMap
}

// Chaque méthode renvoie une nouvelle procédure : la précédente ne change pas.
function procedureWith<TInput, TOutput, TErrors extends ApiErrorMap>(
  spec: ProcedureSpec,
): ApiProcedureBuilder<TInput, TOutput, TErrors> {
  return {
    "~errors": Object.freeze([...spec.codes]),
    "~input": spec.input,
    "~output": spec.output,
    "~errorMap": spec.errorMap,
    input<S extends StandardSchemaV1>(
      schema: S,
    ): ApiProcedureBuilder<InferInput<S>, TOutput, TErrors> {
      return procedureWith<InferInput<S>, TOutput, TErrors>({ ...spec, input: schema })
    },
    output<S extends StandardSchemaV1>(
      schema: S,
    ): ApiProcedureBuilder<TInput, InferOutput<S>, TErrors> {
      return procedureWith<TInput, InferOutput<S>, TErrors>({ ...spec, output: schema })
    },
    errors<const E extends ApiErrorMap>(declared: E): ApiProcedureBuilder<TInput, TOutput, E> {
      return procedureWith<TInput, TOutput, E>({
        ...spec,
        codes: Object.keys(declared),
        errorMap: declared,
      })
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
