import assert from "node:assert/strict"
import { test } from "node:test"
import { oc } from "@orpc/contract"
import { createRouterClient, implement, ORPCError } from "@orpc/server"
import { z } from "zod"
import { ApiError, createApiClient, createApiStore, isDefinedError, safe } from "./index.ts"
import { convertOrpcClientToApiClient, convertOrpcContractToApiContract } from "./orpc.ts"

const orpcContract = {
  todo: {
    getOne: oc
      .input(z.object({ id: z.number() }))
      .output(z.object({ id: z.number() }))
      .errors({ NOT_FOUND: { data: z.object({ id: z.number() }) } }),
    ping: oc.output(z.string()),
  },
}

const apiContract = convertOrpcContractToApiContract(orpcContract)

const os = implement(orpcContract)
const router = os.router({
  todo: {
    getOne: os.todo.getOne.handler(({ input }) => {
      throw new ORPCError("NOT_FOUND", { message: "absent", data: { id: input.id } })
    }),
    ping: os.todo.ping.handler(() => "pong"),
  },
})

test("le contrat converti porte les codes de errorMap, et [] sans erreur", () => {
  assert.deepEqual(apiContract.todo.getOne["~errors"], ["NOT_FOUND"])
  assert.deepEqual(apiContract.todo.ping["~errors"], [])
})

test("une ORPCError du serveur arrive déclarée, avec son code et ses données", async () => {
  const apiClient = createApiClient(apiContract, () =>
    convertOrpcClientToApiClient(createRouterClient(router)),
  )
  const apiStore = createApiStore(apiContract)
  const todoModel = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
  const store = apiStore.createStore(apiClient, { todo: todoModel })

  const result = await safe(store.todo.getOne.call({ input: { id: 3 } }))
  assert.equal(result.isDefined, true)
  if (result.isDefined && result.error.code === "NOT_FOUND") {
    assert.equal(result.error.message, "absent")
    assert.deepEqual(result.error.data, { id: 3 })
  }
  assert.equal(await store.todo.ping.call(), "pong")
})

// Client minimal : une procédure `run` dont le comportement est fourni par le test.
function clientRunning(run: (input: unknown) => unknown) {
  return convertOrpcClientToApiClient({ todo: { run } }) as unknown as {
    todo: { run: (input: unknown) => unknown }
  }
}

test("une erreur de type ORPCError est convertie en ApiError (code/data/cause seulement)", async () => {
  const client = clientRunning(async () => {
    throw Object.assign(new Error("absent"), {
      code: "NOT_FOUND",
      data: { id: 1 },
      defined: true,
      cause: "c",
    })
  })
  const error = await (client.todo.run(1) as Promise<unknown>).catch((e: unknown) => e)
  assert.ok(error instanceof ApiError)
  assert.equal(error.code, "NOT_FOUND")
  assert.equal(error.message, "absent")
  assert.deepEqual(error.data, { id: 1 })
  assert.equal(error.cause, "c")
  assert.equal(error.defined, false)
  assert.equal(isDefinedError(error), false)
})

test("une erreur sans defined booléen ou sans code texte reste intacte", async () => {
  const noDefined = Object.assign(new Error("x"), { code: "A" })
  const badCode = Object.assign(new Error("y"), { code: 42, defined: true })
  for (const thrown of [noDefined, badCode]) {
    const client = clientRunning(async () => {
      throw thrown
    })
    assert.equal(await (client.todo.run(1) as Promise<unknown>).catch((e: unknown) => e), thrown)
  }
})

test("une valeur levée qui n'est pas une Error reste intacte", async () => {
  const plainObject = { code: "A", defined: true }
  const clientObject = clientRunning(async () => {
    throw plainObject
  })
  assert.equal(
    await (clientObject.todo.run(1) as Promise<unknown>).catch((e: unknown) => e),
    plainObject,
  )
  const clientString = clientRunning(async () => {
    throw "texte"
  })
  assert.equal(
    await (clientString.todo.run(1) as Promise<unknown>).catch((e: unknown) => e),
    "texte",
  )
})

test("un appel qui ne renvoie pas de Promise rend la valeur telle quelle", () => {
  const client = clientRunning(() => 42)
  assert.equal(client.todo.run(1), 42)
})

test("les propriétés qui ne sont ni fonction ni objet passent sans proxy", () => {
  const client = convertOrpcClientToApiClient({
    version: "1",
    meta: null,
    todo: {},
  }) as unknown as {
    version: string
    meta: null
  }
  assert.equal(client.version, "1")
  assert.equal(client.meta, null)
})
