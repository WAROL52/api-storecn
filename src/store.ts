import { QueryClient } from "@tanstack/query-core"
import type { ApiClient, ApiContract, ApiGroup, ApiProcedure } from "./contract.ts"
import { resolveProcedure } from "./contract.ts"
import {
  type CustomEndpoint,
  createCustomEndpoint,
  createDerivedEndpoint,
  createEndpoint,
  type DerivedEndpoint,
  type GroupContext,
  type ProcedureEndpoint,
  type ReadableEndpoint,
} from "./endpoint.ts"
import { createState, type State } from "./state.ts"

// Sorties de chaque procédure du groupe, par nom : ce que on.<procédure> sait cibler.
export type OutputsOf<G extends ApiGroup> = {
  readonly [K in keyof G]: G[K] extends ApiProcedure<unknown, infer O> ? O : never
}

export type EndpointOf<P, Q = Record<string, unknown>> =
  P extends ApiProcedure<infer I, infer O> ? ProcedureEndpoint<I, O, Q> : never

export type GroupEndpoints<G extends ApiGroup> = {
  readonly [K in keyof G]: EndpointOf<G[K], OutputsOf<G>>
}

export interface ModelContext<C extends ApiContract, G extends keyof C & string> {
  readonly api: GroupEndpoints<C[G]>
  // État local, ni fetch ni effet : une valeur réactive par store.
  readonly createState: <T>(initial: T) => State<T>
  readonly createEndpoint: {
    // Endpoint personnalisé : logique du modèle, cache propre.
    <TInput, TOutput>(
      name: string,
      fn: (input: TInput) => TOutput | Promise<TOutput>,
    ): CustomEndpoint<TInput, TOutput>
    // Vue dérivée : même clé que le parent, applique select au cache.
    <TInput, TParent, TOutput>(
      parent: ReadableEndpoint<TInput, TParent>,
      options: { readonly select: (data: TParent) => TOutput },
    ): DerivedEndpoint<TInput, TOutput, TParent>
  }
  // Id provisoire négatif : jamais un id serveur, donc reconnaissable (id < 0).
  readonly createTempId: () => number
}

export interface ModelDefinition<C extends ApiContract, G extends keyof C & string, R> {
  readonly group: G
  readonly factory: (context: ModelContext<C, G>) => R
}

// Les clés de models doivent être des groupes du contrat : erreur de compilation sinon.
export type StoreModels<C extends ApiContract, M> = {
  readonly [K in keyof M]: K extends keyof C ? ModelDefinition<C, K & string, unknown> : never
}

export type StoreOf<M> = {
  readonly [K in keyof M]: M[K] extends { readonly factory: (context: never) => infer R }
    ? R
    : never
}

export interface StoreOptions {
  readonly queryClient?: QueryClient
}

export interface ApiStore<C extends ApiContract> {
  readonly contract: C
  defineModel<G extends keyof C & string, R>(
    group: G,
    factory: (context: ModelContext<C, G>) => R,
  ): ModelDefinition<C, G, R>
  createStore<M extends StoreModels<C, M>>(
    client: ApiClient<C>,
    models: M,
    options?: StoreOptions,
  ): StoreOf<M>
}

type AnyModel = ModelDefinition<ApiContract, string, unknown>
type ApiEndpoint = ProcedureEndpoint<unknown, unknown>

const storeQueryClients = new WeakMap<object, QueryClient>()

// Le QueryClient d'un store créé par createStore.
export function queryClientOf(store: object): QueryClient {
  const client = storeQueryClients.get(store)
  if (!client) throw new Error("api-storecn : cet objet n'est pas un store créé par createStore")
  return client
}

export function createApiStore<C extends ApiContract>(contract: C): ApiStore<C> {
  return {
    contract,
    defineModel: (group, factory) => {
      if (!hasOwn(contract, group)) {
        throw new Error(`api-storecn : le groupe « ${group} » n'existe pas dans le contrat`)
      }
      return { group, factory }
    },
    createStore: (client, models, options) =>
      buildStore(contract, client, models, options ?? {}) as StoreOf<typeof models>,
  }
}

function buildStore(
  contract: ApiContract,
  client: unknown,
  models: object,
  options: StoreOptions,
): Record<string, unknown> {
  const queryClient = options.queryClient ?? new QueryClient()
  const store: Record<string, unknown> = {}
  let tempCount = 0
  const createTempId = () => {
    tempCount += 1
    return -tempCount
  }

  const entries: [string, AnyModel][] = Object.entries(models)
  for (const [group, definition] of entries) {
    const groupContract = hasOwn(contract, group) ? contract[group] : undefined
    if (groupContract === undefined) {
      throw new Error(`api-storecn : le groupe « ${group} » n'existe pas dans le contrat`)
    }
    if (definition.group !== group) {
      throw new Error(`api-storecn : la clé « ${group} » porte le modèle « ${definition.group} »`)
    }

    const procedures = Object.keys(groupContract)
    const groupContext: GroupContext = {
      name: group,
      queryClient,
      state: { inFlight: 0 },
      procedures,
    }
    const context: ModelContext<ApiContract, string> = {
      // Le contrat générique n'expose pas les types par groupe : le cast est propre à cette ligne.
      api: buildApi(groupContract, client, groupContext) as ModelContext<
        ApiContract,
        string
      >["api"],
      createEndpoint: modelEndpointFactory(groupContext, groupContract),
      createState,
      createTempId,
    }
    store[group] = definition.factory(context)
  }

  storeQueryClients.set(store, queryClient)
  return store
}

// createEndpoint de la fabrique : endpoint personnalisé (nom, fn) ou vue dérivée (parent, { select }).
function modelEndpointFactory(
  group: GroupContext,
  groupContract: ApiGroup,
): ModelContext<ApiContract, string>["createEndpoint"] {
  const customNames = new Set<string>()

  function createModelEndpoint<TInput, TOutput>(
    name: string,
    fn: (input: TInput) => TOutput | Promise<TOutput>,
  ): CustomEndpoint<TInput, TOutput>
  function createModelEndpoint<TInput, TParent, TOutput>(
    parent: ReadableEndpoint<TInput, TParent>,
    options: { readonly select: (data: TParent) => TOutput },
  ): DerivedEndpoint<TInput, TOutput, TParent>
  function createModelEndpoint(first: unknown, second: unknown): unknown {
    if (typeof first === "string") {
      if (hasOwn(groupContract, first)) {
        throw new Error(
          `api-storecn : « ${first} » est déjà une procédure du groupe « ${group.name} »`,
        )
      }
      if (customNames.has(first)) {
        throw new Error(
          `api-storecn : l'endpoint « ${first} » est défini deux fois dans « ${group.name} »`,
        )
      }
      customNames.add(first)
      // Les surcharges garantissent le type de fn ; le cast ne sert qu'à l'implémentation.
      return createCustomEndpoint(first, second as (input: unknown) => unknown, group)
    }
    if (!isReadableEndpoint(first) || !isSelectOption(second)) {
      throw new Error("api-storecn : createEndpoint attend (nom, fn) ou (vue, { select })")
    }
    return createDerivedEndpoint(first, second.select)
  }
  return createModelEndpoint
}

function isReadableEndpoint(value: unknown): value is ReadableEndpoint<unknown, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    "call" in value &&
    "getCached" in value &&
    "queryOptions" in value
  )
}

function isSelectOption(value: unknown): value is { readonly select: (data: unknown) => unknown } {
  return typeof value === "object" && value !== null && "select" in value
}

function buildApi(
  groupContract: ApiGroup,
  client: unknown,
  group: GroupContext,
): Record<string, ApiEndpoint> {
  const api: Record<string, ApiEndpoint> = {}
  for (const procedure of Object.keys(groupContract)) {
    const call = resolveProcedure(client, group.name, procedure)
    api[procedure] = createEndpoint({ procedure, call }, group)
  }
  return api
}

function hasOwn(object: object, key: string): boolean {
  return Object.hasOwn(object, key)
}
