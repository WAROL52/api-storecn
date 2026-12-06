// Erreurs : classe commune, erreurs déclarées dans le contrat, et les helpers safe et isDefinedError.
// Forme calquée sur ORPCError (code, message, data, defined, cause). Aucune notion HTTP ici : c'est l'adaptateur.
import type { InferOutput, StandardSchemaV1 } from "./contract.ts"

// Marqueur de type seul : le type des données d'une erreur déclarée, sans schéma à l'exécution.
// Préférez un schéma Standard Schema : `data: z.object({...})`. Ce marqueur reste pour les cas sans schéma.
export interface ApiErrorData<T> {
  readonly "~data"?: T
}

// Helper : renvoie une valeur vide, typée par T. Ne valide rien.
export function apiErrorData<T>(): ApiErrorData<T> {
  return {}
}

// Donnée d'une erreur déclarée : un schéma Standard Schema, ou le marqueur apiErrorData.
export type ApiErrorDataSchema = ApiErrorData<unknown> | StandardSchemaV1<unknown, unknown>

export type ApiErrorMap = Readonly<Record<string, { readonly data?: ApiErrorDataSchema }>>
export type NoErrors = Record<never, never>

export type ApiErrorDataOf<D> = D extends { readonly data: infer S extends StandardSchemaV1 }
  ? InferOutput<S>
  : D extends { readonly data: ApiErrorData<infer T> }
    ? T
    : undefined

export interface ApiErrorOptions<TData> {
  readonly message?: string
  readonly data?: TData
  readonly cause?: unknown
}

export class ApiError<TCode extends string = string, TData = unknown> extends Error {
  readonly code: TCode
  readonly data: TData
  // Vrai si le code est déclaré pour la procédure qui l'a levé. Seul ce module le marque.
  readonly defined: boolean

  constructor(code: TCode, options: ApiErrorOptions<TData> = {}) {
    super(options.message ?? code, { cause: options.cause })
    this.name = "ApiError"
    this.code = code
    this.data = options.data as TData
    this.defined = false
  }
}

// Erreurs déclarées par un contrat : une ApiError typée par son code et les données de ce code.
export type DeclaredError<E extends ApiErrorMap> = {
  [K in keyof E & string]: ApiError<K, ApiErrorDataOf<E[K]>>
}[keyof E & string]

// Ce qu'un appel peut lever : une erreur déclarée, ou une erreur inconnue.
export type ApiErrorOf<E extends ApiErrorMap> = DeclaredError<E> | Error

// Marque de type portée par la Promise d'un appel : les erreurs déclarées, à l'exécution absentes.
export interface ApiCallMarker<E extends ApiErrorMap> {
  readonly "~errors"?: E
}

export type ApiCall<O, E extends ApiErrorMap> = Promise<O> & ApiCallMarker<E>

// Vrai seulement pour une ApiError marquée déclarée.
export function isDefinedError<T>(error: T): error is Extract<T, ApiError<string, unknown>> {
  return error instanceof ApiError && error.defined
}

function markDefined<TCode extends string, TData>(
  error: ApiError<TCode, TData>,
): ApiError<TCode, TData> {
  const marked = new ApiError<TCode, TData>(error.code, {
    message: error.message,
    data: error.data as TData,
    cause: error.cause,
  })
  ;(marked as { defined: boolean }).defined = true
  return marked
}

// Marque une erreur comme déclarée si son code figure dans la liste de la procédure. Les autres restent telles quelles.
export function toDefinedError(error: unknown, codes: readonly string[]): unknown {
  if (!(error instanceof ApiError) || error.defined || !codes.includes(error.code)) return error
  return markDefined(error)
}

// Enveloppe un appel réseau : ses erreurs passent par toDefinedError.
export function markDeclared<TInput, TOutput>(
  call: (input: TInput) => Promise<TOutput>,
  codes: readonly string[],
): (input: TInput) => Promise<TOutput> {
  return async (input) => {
    try {
      return await call(input)
    } catch (error) {
      throw toDefinedError(error, codes)
    }
  }
}

export type SafeTuple<TError, TData, TDefined extends boolean> = readonly [
  error: TError,
  data: TData,
  isDefined: TDefined,
] & { readonly error: TError; readonly data: TData; readonly isDefined: TDefined }

export type SafeResult<O, E extends ApiErrorMap = NoErrors> =
  | SafeTuple<null, O, false>
  | SafeTuple<DeclaredError<E>, undefined, true>
  | SafeTuple<Error, undefined, false>

// Renvoie le résultat sous deux formes : tuple [error, data, isDefined] ou objet { error, data, isDefined }.
function safeResult(error: unknown, data: unknown, isDefined: boolean): unknown {
  return Object.assign([error, data, isDefined], { error, data, isDefined })
}

// Ne lève jamais : renvoie l'erreur, déclarée ou non, à la place de la valeur.
export async function safe<O, E extends ApiErrorMap = NoErrors>(
  promise: ApiCall<O, E>,
): Promise<SafeResult<O, E>> {
  try {
    return safeResult(null, await promise, false) as SafeResult<O, E>
  } catch (error) {
    return safeResult(error, undefined, isDefinedError(error)) as SafeResult<O, E>
  }
}
