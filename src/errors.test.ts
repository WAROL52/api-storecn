import assert from "node:assert/strict"
import { test } from "node:test"
// Cas interne : le garde "déjà marqué" de toDefinedError n'est pas exprimable via l'interface publique.
import { toDefinedError } from "./errors.ts"
import {
  type ApiCall,
  ApiError,
  apiErrorData,
  apiProcedure,
  createApiClient,
  createApiContract,
  createApiStore,
  isDefinedError,
  safe,
} from "./index.ts"

const declared = {
  RATE_LIMITED: { data: apiErrorData<{ retryAfter: number }>() },
  UNAUTHORIZED: {},
} as const

type Declared = typeof declared

test("ApiError : message par défaut = code, non déclarée par défaut", () => {
  const error = new ApiError("NOT_FOUND")
  assert.equal(error.message, "NOT_FOUND")
  assert.equal(error.code, "NOT_FOUND")
  assert.equal(error.name, "ApiError")
  assert.equal(error.defined, false)
  assert.equal(error.data, undefined)
  assert.ok(error instanceof Error)
})

test("ApiError : message, données et cause sont gardés ; defined n'est pas forgeable", () => {
  const cause = new Error("réseau")
  const error = new ApiError("RATE_LIMITED", {
    message: "trop de requêtes",
    data: { retryAfter: 60 },
    cause,
  })
  assert.equal(error.message, "trop de requêtes")
  assert.deepEqual(error.data, { retryAfter: 60 })
  assert.equal(error.cause, cause)
  assert.equal(error.defined, false)
})

test("apiErrorData renvoie une valeur vide", () => {
  assert.deepEqual(apiErrorData<{ retryAfter: number }>(), {})
})

test("isDefinedError : vrai seulement pour une erreur marquée déclarée", () => {
  assert.equal(isDefinedError(new Error("x")), false)
  assert.equal(isDefinedError(new ApiError("X")), false)

  const contract = createApiContract({
    todo: { get: apiProcedure<undefined, number>().errors({ X: {} }) },
  })
  const apiStore = createApiStore(contract)
  const model = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
  const store = apiStore.createStore(
    createApiClient(contract, () => ({
      todo: {
        get: async () => {
          throw new ApiError("X")
        },
      },
    })),
    { todo: model },
  )

  return store.todo.get.call().then(
    () => assert.fail("expected error"),
    (error: unknown) => {
      assert.ok(error instanceof ApiError)
      assert.equal(isDefinedError(error), true)
    },
  )
})

test("isDefinedError : affine le type vers les erreurs déclarées", async () => {
  const contract = createApiContract({
    todo: {
      get: apiProcedure<undefined, number>().errors({
        RATE_LIMITED: { data: apiErrorData<{ retryAfter: number }>() },
      }),
    },
  })
  const apiStore = createApiStore(contract)
  const model = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
  const store = apiStore.createStore(
    createApiClient(contract, () => ({
      todo: {
        get: async () => {
          throw new ApiError("RATE_LIMITED", { data: { retryAfter: 5 } })
        },
      },
    })),
    { todo: model },
  )

  const result = await safe(store.todo.get.call())
  if (result.isDefined && result.error.code === "RATE_LIMITED") {
    const seconds: number = result.error.data.retryAfter
    assert.equal(seconds, 5)
  }
})

test("toDefinedError (interne) : ne re-marque pas une erreur déjà marquée", async () => {
  const contract = createApiContract({
    todo: { get: apiProcedure<undefined, number>().errors({ X: {} }) },
  })
  const apiStore = createApiStore(contract)
  const model = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
  const store = apiStore.createStore(
    createApiClient(contract, () => ({
      todo: {
        get: async () => {
          throw new ApiError("X")
        },
      },
    })),
    { todo: model },
  )

  const error = await store.todo.get.call().catch((e: unknown) => e)
  assert.equal(toDefinedError(error, ["X"]), error)
})

test("le store marque seulement les codes déclarés et laisse les autres intacts", async () => {
  const contract = createApiContract({
    todo: { get: apiProcedure<undefined, number>().errors({ X: {} }) },
  })
  const apiStore = createApiStore(contract)
  const model = apiStore.defineModel("todo", ({ api }) => ({ ...api }))

  const declaredStore = apiStore.createStore(
    createApiClient(contract, () => ({
      todo: {
        get: async () => {
          throw new ApiError("X")
        },
      },
    })),
    { todo: model },
  )
  await assert.rejects(declaredStore.todo.get.call(), (error: unknown) => isDefinedError(error))

  const unknownStore = apiStore.createStore(
    createApiClient(contract, () => ({
      todo: {
        get: async () => {
          throw new Error("boom")
        },
      },
    })),
    { todo: model },
  )
  await assert.rejects(unknownStore.todo.get.call(), /boom/)

  const undeclaredCodeStore = apiStore.createStore(
    createApiClient(contract, () => ({
      todo: {
        get: async () => {
          throw new ApiError("Y")
        },
      },
    })),
    { todo: model },
  )
  const undeclared = await undeclaredCodeStore.todo.get.call().catch((e: unknown) => e)
  assert.ok(undeclared instanceof ApiError)
  assert.equal(undeclared.defined, false)
})

test("safe : valeur, erreur déclarée et erreur inconnue, en tuple et en objet", async () => {
  const success = await safe(Promise.resolve(42) as ApiCall<number, Declared>)
  assert.deepEqual([success[0], success[1], success[2]], [null, 42, false])
  assert.deepEqual([success.error, success.data, success.isDefined], [null, 42, false])

  const rate = new ApiError("RATE_LIMITED", { data: { retryAfter: 60 } })
  const markedRate = toDefinedError(rate, ["RATE_LIMITED"]) as ApiError<
    "RATE_LIMITED",
    { retryAfter: number }
  >
  const declaredResult = await safe(Promise.reject(markedRate) as ApiCall<number, Declared>)
  assert.equal(declaredResult.isDefined, true)
  assert.equal(declaredResult.error, markedRate)
  assert.equal(declaredResult.data, undefined)

  const boom = new Error("boom")
  const unknownResult = await safe(Promise.reject(boom) as ApiCall<number, Declared>)
  assert.equal(unknownResult.isDefined, false)
  assert.equal(unknownResult.error, boom)
})

test("safe : le type de l'erreur suit les codes déclarés", async () => {
  const marked = toDefinedError(new ApiError("RATE_LIMITED", { data: { retryAfter: 1 } }), [
    "RATE_LIMITED",
  ]) as ApiError<"RATE_LIMITED", { retryAfter: number }>
  const result = await safe(Promise.reject(marked) as ApiCall<number, Declared>)
  if (result.isDefined && result.error.code === "RATE_LIMITED") {
    const seconds: number = result.error.data.retryAfter
    assert.equal(seconds, 1)
    // @ts-expect-error : retryAfter est un nombre, pas une chaîne
    const wrong: string = result.error.data.retryAfter
    assert.equal(typeof wrong, "number")
  }
})
