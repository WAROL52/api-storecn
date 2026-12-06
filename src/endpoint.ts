import type {
  FetchQueryOptions,
  MutationOptions,
  QueryClient,
  QueryKey,
} from "@tanstack/query-core"
import type { ApiCall, ApiErrorMap, ApiErrorOf, NoErrors } from "./errors.ts"

// Ce que l'ApiClient fournit pour une procédure. Forme structurelle, sans oRPC.
export interface ApiSource<TInput, TOutput> {
  readonly procedure: string
  call(input: TInput): Promise<TOutput>
}

// Partagé par tous les endpoints d'un groupe (un modèle). Compte les mutations en vol.
export interface GroupState {
  inFlight: number
}

export interface GroupContext {
  readonly name: string
  readonly queryClient: QueryClient
  readonly state: GroupState
  // Noms des procédures du groupe : cibles possibles de on.<procédure> dans optimistic.
  readonly procedures: readonly string[]
}

// Entrée optionnelle quand le type l'admet : call() ou call({ input }).
export type CallArgs<TInput> = undefined extends TInput
  ? [args?: { input?: TInput }]
  : [args: { input: TInput }]

export type OptionalInput<TInput> = undefined extends TInput ? [input?: TInput] : [input: TInput]

export interface OptimisticPatch {
  readonly queryKey: QueryKey
  readonly update: (old: unknown) => unknown
}

// Élément d'une liste en cache : le type de la sortie si c'est un tableau, sinon unknown.
export type ItemOf<T> = T extends readonly (infer I)[] ? I : unknown

// Filtre et transformation d'un élément de liste, évalués avec les variables de la mutation.
export type Matcher<TVars> = (item: unknown, variables: TVars) => boolean
export type Updater<TVars> = (item: unknown, variables: TVars) => unknown

export interface OptimisticHelpers<TVars> {
  readonly selector: {
    // Correspond si item[key] === variables[key].
    matchKey<K extends keyof TVars & string>(key: K): Matcher<TVars>
  }
  readonly updater: {
    // Fusionne les variables dans l'élément : { ...item, ...variables }.
    mergeInput(): Updater<TVars>
    custom(fn: Updater<TVars>): Updater<TVars>
  }
}

// Cible d'une procédure du groupe. input : entrée de la requête (undefined si elle n'en a pas).
export interface OptimisticTarget<TVars, TItem> {
  append(make: (variables: TVars) => TItem, input?: unknown): OptimisticPatch
  update(match: Matcher<TVars>, updater: Updater<TVars>, input?: unknown): OptimisticPatch
  remove(match: Matcher<TVars>, input?: unknown): OptimisticPatch
}

// on.<procédure> pour chaque procédure du groupe.
export type OptimisticOn<TVars, TQueries> = {
  readonly [K in keyof TQueries]: OptimisticTarget<TVars, ItemOf<TQueries[K]>>
}

export interface MutationConfig<TInput, TQueries = Record<string, unknown>> {
  readonly optimistic?: (
    on: OptimisticOn<TInput, TQueries>,
    helpers: OptimisticHelpers<TInput>,
  ) => readonly OptimisticPatch[]
  // Remplace l'invalidation par défaut du groupe. [] la désactive.
  readonly invalidates?: readonly QueryKey[]
}

export interface MutationCallbacks<TInput, TOutput, TErrors extends ApiErrorMap = NoErrors> {
  readonly onSuccess?: MutationOptions<TOutput, ApiErrorOf<TErrors>, TInput, unknown>["onSuccess"]
  readonly onError?: MutationOptions<TOutput, ApiErrorOf<TErrors>, TInput, unknown>["onError"]
  readonly onSettled?: MutationOptions<TOutput, ApiErrorOf<TErrors>, TInput, unknown>["onSettled"]
}

export interface MutationSnapshot {
  readonly snapshots: readonly { readonly queryKey: QueryKey; readonly value: unknown }[]
}

export interface CacheMaintenance<TInput, TOutput> {
  invalidate(...args: OptionalInput<TInput>): Promise<void>
  cancel(...args: OptionalInput<TInput>): Promise<void>
  setData(input: TInput, value: TOutput | ((old: TOutput | undefined) => TOutput | undefined)): void
}

// Lecture seule d'un endpoint : ce qu'une vue dérivée sait lire du parent.
export interface ReadableEndpoint<TInput, TOutput> {
  call(...args: CallArgs<TInput>): Promise<TOutput>
  getCached(...args: OptionalInput<TInput>): TOutput | undefined
  queryOptions(options?: { input?: TInput } & Record<string, unknown>): FetchQueryOptions<TOutput>
}

// Endpoint d'une procédure : mêmes options (lecture et écriture) pour toutes.
// Le choix du mode se fait à l'appel : call (cache d'abord) ou mutate (optimiste).
export interface ProcedureEndpoint<
  TInput,
  TOutput,
  TQueries = Record<string, unknown>,
  TErrors extends ApiErrorMap = NoErrors,
> extends CacheMaintenance<TInput, TOutput>,
    ReadableEndpoint<TInput, TOutput> {
  queryKey(input: TInput): QueryKey
  queryOptions(options?: { input?: TInput } & Record<string, unknown>): FetchQueryOptions<TOutput>
  mutationKey(): QueryKey
  mutationOptions(
    callbacks?: MutationCallbacks<TInput, TOutput, TErrors>,
  ): MutationOptions<TOutput, ApiErrorOf<TErrors>, TInput, MutationSnapshot>
  // Synchrone, cache seul.
  getCached(...args: OptionalInput<TInput>): TOutput | undefined
  // Cache d'abord ; réseau si absent.
  call(...args: CallArgs<TInput>): ApiCall<TOutput, TErrors>
  // Optimiste, puis invalidation du groupe.
  mutate(...args: CallArgs<TInput>): ApiCall<TOutput, TErrors>
  // Réseau forcé ; met le cache à jour.
  fetch(...args: CallArgs<TInput>): ApiCall<TOutput, TErrors>
  customize(
    next: MutationConfig<TInput, TQueries>,
  ): ProcedureEndpoint<TInput, TOutput, TQueries, TErrors>
}

export interface CustomEndpoint<TInput, TOutput> extends CacheMaintenance<TInput, TOutput> {
  readonly kind: "custom"
  // Exécute toujours fn, puis écrit le résultat dans le cache.
  call(...args: CallArgs<TInput>): Promise<TOutput>
  // Dernier résultat écrit par call pour cette entrée.
  getCached(...args: OptionalInput<TInput>): TOutput | undefined
}

// Marque une Promise d'appel avec ses erreurs déclarées : type seul, la valeur est la même.
function withErrors<TOutput, TErrors extends ApiErrorMap>(
  promise: Promise<TOutput>,
): ApiCall<TOutput, TErrors> {
  return promise as ApiCall<TOutput, TErrors>
}

// Lit l'entrée d'un appel `{ input }`. Le seul cast est justifié par CallArgs.
function callInput<TInput>(args: readonly unknown[]): TInput {
  const [first] = args
  const input =
    typeof first === "object" && first !== null && "input" in first ? first.input : undefined
  return input as TInput
}

// Lit l'entrée positionnelle de getCached(input?) / invalidate(input?).
function positionalInput<TInput>(args: readonly unknown[]): TInput {
  return args[0] as TInput
}

function maintenance<TInput, TOutput>(
  client: QueryClient,
  prefixOf: (input: TInput | undefined) => QueryKey,
  keyOf: (input: TInput) => QueryKey,
): CacheMaintenance<TInput, TOutput> {
  return {
    invalidate: async (...args) => {
      await client.invalidateQueries({ queryKey: prefixOf(positionalInput<TInput>(args)) })
    },
    cancel: async (...args) => {
      await client.cancelQueries({ queryKey: prefixOf(positionalInput<TInput>(args)) })
    },
    setData: (input, value) => {
      client.setQueryData(keyOf(input), value)
    },
  }
}

function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

function recordOf(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? { ...value } : {}
}

function readKey(value: unknown, key: string): unknown {
  return recordOf(value)[key]
}

function optimisticHelpers<TVars>(): OptimisticHelpers<TVars> {
  return {
    selector: {
      matchKey: (key) => (item, variables) => readKey(item, key) === readKey(variables, key),
    },
    updater: {
      mergeInput: () => (item, variables) => ({ ...recordOf(item), ...recordOf(variables) }),
      custom: (fn) => fn,
    },
  }
}

// Cibles d'écriture optimiste, une par procédure du groupe, liées aux variables de la mutation.
function buildOn<TVars, TQueries>(
  group: GroupContext,
  variables: TVars,
): OptimisticOn<TVars, TQueries> {
  const on: Record<string, OptimisticTarget<TVars, unknown>> = {}
  for (const procedure of group.procedures) {
    const queryKeyOf = (input: unknown): QueryKey => [group.name, procedure, { input }]
    on[procedure] = {
      append: (make, input) => ({
        queryKey: queryKeyOf(input),
        update: (old) => (isList(old) ? [...old, make(variables)] : old),
      }),
      update: (match, updater, input) => ({
        queryKey: queryKeyOf(input),
        update: (old) =>
          isList(old)
            ? old.map((item) => (match(item, variables) ? updater(item, variables) : item))
            : old,
      }),
      remove: (match, input) => ({
        queryKey: queryKeyOf(input),
        update: (old) => (isList(old) ? old.filter((item) => !match(item, variables)) : old),
      }),
    }
  }
  // Les noms de procédures sont connus à l'exécution seulement : le cast relie chaque nom à son type.
  return on as OptimisticOn<TVars, TQueries>
}

// Endpoint d'une procédure. Clés : [groupe, procédure, { input }] pour les lectures,
// [groupe, procédure] pour les écritures.
export function createEndpoint<
  TInput,
  TOutput,
  TQueries = Record<string, unknown>,
  TErrors extends ApiErrorMap = NoErrors,
>(
  source: ApiSource<TInput, TOutput>,
  group: GroupContext,
  config: MutationConfig<TInput, TQueries> = {},
): ProcedureEndpoint<TInput, TOutput, TQueries, TErrors> {
  const { queryClient: client } = group
  const keyOf = (input: TInput): QueryKey => [group.name, source.procedure, { input }]
  const prefixOf = (input: TInput | undefined): QueryKey =>
    input === undefined ? [group.name, source.procedure] : keyOf(input)
  const queryFnFor = (input: TInput) => () => source.call(input)

  const mutationOptions = (
    callbacks: MutationCallbacks<TInput, TOutput, TErrors> = {},
  ): MutationOptions<TOutput, ApiErrorOf<TErrors>, TInput, MutationSnapshot> => ({
    mutationKey: [group.name, source.procedure],
    mutationFn: (input: TInput) => source.call(input),
    onMutate: async (variables) => {
      group.state.inFlight += 1
      const patches =
        config.optimistic?.(
          buildOn<TInput, TQueries>(group, variables),
          optimisticHelpers<TInput>(),
        ) ?? []
      await Promise.all(patches.map((p) => client.cancelQueries({ queryKey: p.queryKey })))
      const snapshots = patches.map((p) => ({
        queryKey: p.queryKey,
        value: client.getQueryData(p.queryKey),
      }))
      for (const p of patches) client.setQueryData(p.queryKey, p.update)
      return { snapshots }
    },
    onError: async (error, variables, snapshot, mutationContext) => {
      // Restaure seulement si cette mutation est la seule en vol.
      if (group.state.inFlight === 1) {
        for (const s of snapshot?.snapshots ?? []) client.setQueryData(s.queryKey, s.value)
      }
      await callbacks.onError?.(error, variables, snapshot, mutationContext)
    },
    onSettled: async (data, error, variables, snapshot, mutationContext) => {
      group.state.inFlight -= 1
      if (group.state.inFlight === 0) {
        const keys = config.invalidates ?? [[group.name]]
        await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })))
      }
      await callbacks.onSettled?.(data, error, variables, snapshot, mutationContext)
    },
    onSuccess: callbacks.onSuccess,
  })

  const callQuery = (...args: CallArgs<TInput>): ApiCall<TOutput, TErrors> => {
    const input = callInput<TInput>(args)
    return withErrors<TOutput, TErrors>(
      client.ensureQueryData({ queryKey: keyOf(input), queryFn: queryFnFor(input) }),
    )
  }

  const callMutation = (...args: CallArgs<TInput>): ApiCall<TOutput, TErrors> =>
    withErrors<TOutput, TErrors>(
      client.getMutationCache().build(client, mutationOptions()).execute(callInput<TInput>(args)),
    )

  const endpoint: ProcedureEndpoint<TInput, TOutput, TQueries, TErrors> = {
    ...maintenance<TInput, TOutput>(client, prefixOf, keyOf),
    queryKey: keyOf,
    queryOptions: (options = {}) => {
      const input = callInput<TInput>([options])
      return { ...options, queryKey: keyOf(input), queryFn: queryFnFor(input) }
    },
    mutationKey: () => [group.name, source.procedure],
    mutationOptions: (callbacks) => mutationOptions(callbacks),
    getCached: (...args) => client.getQueryData<TOutput>(keyOf(positionalInput<TInput>(args))),
    call: callQuery,
    mutate: callMutation,
    fetch: (...args) => {
      const input = callInput<TInput>(args)
      return withErrors<TOutput, TErrors>(
        client.fetchQuery({ queryKey: keyOf(input), queryFn: queryFnFor(input), staleTime: 0 }),
      )
    },
    customize: (next) => createEndpoint(source, group, { ...config, ...next }),
  }
  return Object.freeze(endpoint)
}

// Endpoint personnalisé : clé [groupe, nom, { input }]. Pas de procédure serveur.
export function createCustomEndpoint<TInput, TOutput>(
  name: string,
  fn: (input: TInput) => TOutput | Promise<TOutput>,
  group: GroupContext,
): CustomEndpoint<TInput, TOutput> {
  const { queryClient: client } = group
  const keyOf = (input: TInput): QueryKey => [group.name, name, { input }]
  const prefixOf = (input: TInput | undefined): QueryKey =>
    input === undefined ? [group.name, name] : keyOf(input)

  const endpoint: CustomEndpoint<TInput, TOutput> = {
    kind: "custom",
    ...maintenance<TInput, TOutput>(client, prefixOf, keyOf),
    call: async (...args) => {
      const input = callInput<TInput>(args)
      const result = await fn(input)
      client.setQueryData(keyOf(input), result)
      return result
    },
    getCached: (...args) => client.getQueryData<TOutput>(keyOf(positionalInput<TInput>(args))),
  }
  return Object.freeze(endpoint)
}

// Vue dérivée : même clé que le parent, lit son cache, applique select. Pas de maintenance propre.
export interface DerivedEndpoint<TInput, TOutput, TParent> {
  readonly kind: "derived"
  call(...args: CallArgs<TInput>): Promise<TOutput>
  getCached(...args: OptionalInput<TInput>): TOutput | undefined
  queryOptions(
    options?: { input?: TInput } & Record<string, unknown>,
  ): FetchQueryOptions<TParent> & { readonly select: (data: TParent) => TOutput }
}

export function createDerivedEndpoint<TInput, TParent, TOutput>(
  parent: ReadableEndpoint<TInput, TParent>,
  select: (data: TParent) => TOutput,
): DerivedEndpoint<TInput, TOutput, TParent> {
  const endpoint: DerivedEndpoint<TInput, TOutput, TParent> = {
    kind: "derived",
    call: async (...args) => select(await parent.call(...args)),
    getCached: (...args) => {
      const data = parent.getCached(...args)
      return data === undefined ? undefined : select(data)
    },
    queryOptions: (options) => ({ ...parent.queryOptions(options), select }),
  }
  return Object.freeze(endpoint)
}
