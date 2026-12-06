import assert from "node:assert/strict"
import { test } from "node:test"
import {
  ApiError,
  apiErrorData,
  apiProcedure,
  createApiClient,
  createApiContract,
  createApiStore,
  isDefinedError,
  safe,
} from "./index.ts"

const contract = createApiContract({
  todo: {
    create: apiProcedure<{ text: string }, { id: number }>().errors({
      RATE_LIMITED: { data: apiErrorData<{ retryAfter: number }>() },
    }),
  },
})

// Un store dont le client exécute `fail` à chaque appel de create.
function storeFailing(fail: () => never) {
  const client = createApiClient(contract, () => ({
    todo: {
      create: async () => fail(),
    },
  }))
  const apiStore = createApiStore(contract)
  const todoModel = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
  return apiStore.createStore(client, { todo: todoModel })
}

test("une erreur déclarée levée par le client sort déclarée au mutate", async () => {
  const store = storeFailing(() => {
    throw new ApiError("RATE_LIMITED", { data: { retryAfter: 7 } })
  })
  const result = await safe(store.todo.create.mutate({ input: { text: "x" } }))
  assert.equal(result.isDefined, true)
  if (result.isDefined && result.error.code === "RATE_LIMITED") {
    assert.equal(result.error.data.retryAfter, 7)
  }
})

test("une erreur déclarée sort déclarée aussi au call", async () => {
  const store = storeFailing(() => {
    throw new ApiError("RATE_LIMITED", { data: { retryAfter: 2 } })
  })
  const result = await safe(store.todo.create.call({ input: { text: "x" } }))
  assert.equal(result.isDefined, true)
})

test("un code absent du contrat reste une erreur inconnue", async () => {
  const store = storeFailing(() => {
    throw new ApiError("NOT_IN_CONTRACT")
  })
  const result = await safe(store.todo.create.mutate({ input: { text: "x" } }))
  assert.equal(result.isDefined, false)
  assert.ok(result.error instanceof ApiError)
})

test("une erreur ordinaire reste une erreur inconnue", async () => {
  const store = storeFailing(() => {
    throw new Error("réseau coupé")
  })
  const result = await safe(store.todo.create.mutate({ input: { text: "x" } }))
  assert.equal(result.isDefined, false)
  assert.equal(isDefinedError(result.error), false)
})
