import assert from "node:assert/strict"
import { test } from "node:test"
import { apiProcedure, createApiClient, createApiContract } from "./index.ts"

const contract = createApiContract({
  todo: { getAll: apiProcedure<undefined, number>() },
})

test("createApiClient refuse une fabrique qui ne renvoie pas d'objet", () => {
  assert.throws(() => createApiClient(contract, () => null as never), /todo\.getAll/)
})

test("createApiClient refuse un groupe absent du client", () => {
  assert.throws(
    () => createApiClient(contract, () => ({ todo: undefined }) as never),
    /todo\.getAll/,
  )
})
