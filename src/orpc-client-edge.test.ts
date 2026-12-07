import assert from "node:assert/strict"
import { test } from "node:test"
import { ApiError, isDefinedError, markDeclared } from "./errors.ts"
import { convertOrpcClientToApiClient } from "./orpc.ts"

// Client minimal : une procédure `run` dont le comportement est fourni par le test.
function clientRunning(run: (input: unknown) => unknown) {
  return convertOrpcClientToApiClient({ todo: { run } }) as unknown as {
    todo: { run: (input: unknown) => unknown }
  }
}

function orpcLike(message = "absent") {
  return Object.assign(new Error(message), {
    code: "NOT_FOUND",
    data: { id: 1 },
    defined: false,
    cause: "c",
  })
}

test("groupe en objet simple : la procédure convertie est résolue et appelée", async () => {
  const client = convertOrpcClientToApiClient({
    todo: { ping: async (input: unknown) => ({ echo: input }) },
  }) as unknown as { todo: { ping: (input: unknown) => Promise<{ echo: unknown }> } }
  assert.deepEqual(await client.todo.ping(7), { echo: 7 })
})

test("procédure synchrone : la valeur non-Promise passe telle quelle (même référence)", () => {
  const value = { answer: 42 }
  const client = clientRunning(() => value)
  assert.equal(client.todo.run(1), value)
})

test("procédure synchrone qui throw une erreur type ORPCError : rejet ApiError converti", async () => {
  const client = clientRunning(() => {
    throw orpcLike()
  })
  const error = await (client.todo.run(1) as Promise<unknown>).catch((e: unknown) => e)
  assert.ok(error instanceof ApiError)
  assert.equal(error.code, "NOT_FOUND")
  assert.equal(error.message, "absent")
  assert.deepEqual(error.data, { id: 1 })
  assert.equal(error.cause, "c")
  assert.equal(error.defined, false)
})

test("procédure synchrone qui throw une erreur ordinaire : rejet avec l'erreur d'origine", async () => {
  const boom = new Error("boom")
  const client = clientRunning(() => {
    throw boom
  })
  assert.equal(await (client.todo.run(1) as Promise<unknown>).catch((e: unknown) => e), boom)
})

test("procédure synchrone qui throw une valeur non-Error : rejet avec la valeur telle quelle", async () => {
  const client = clientRunning(() => {
    throw "texte"
  })
  assert.equal(await (client.todo.run(1) as Promise<unknown>).catch((e: unknown) => e), "texte")
})

test("procédure synchrone qui throw un ORPCError-like sans defined : rejet d'origine, sans conversion", async () => {
  const thrown = Object.assign(new Error("x"), { code: "A", data: { id: 2 } })
  const client = clientRunning(() => {
    throw thrown
  })
  assert.equal(await (client.todo.run(1) as Promise<unknown>).catch((e: unknown) => e), thrown)
})

test("rejet avec une ApiError déjà marquée déclarée : double conversion, defined perdu (épinglé)", async () => {
  const marked = markDeclared(async () => {
    throw new ApiError("NOT_FOUND", { data: { id: 1 } })
  }, ["NOT_FOUND"])
  let caught: unknown
  try {
    await marked(undefined)
  } catch (e) {
    caught = e
  }
  assert.ok(isDefinedError(caught))

  const client = convertOrpcClientToApiClient({
    todo: {
      run: async () => {
        throw caught
      },
    },
  }) as unknown as { todo: { run: (input: unknown) => Promise<unknown> } }
  const error = await client.todo.run(1).catch((e: unknown) => e)
  assert.ok(error instanceof ApiError)
  assert.notEqual(error, caught)
  assert.equal(error.code, "NOT_FOUND")
  assert.deepEqual(error.data, { id: 1 })
  assert.equal(error.defined, false)
  assert.equal(isDefinedError(error), false)
})

test("racine primitive ou null : la conversion elle-même rend la valeur telle quelle", () => {
  assert.equal(convertOrpcClientToApiClient("texte" as never), "texte")
  assert.equal(convertOrpcClientToApiClient(42 as never), 42)
  assert.equal(convertOrpcClientToApiClient(null as never), null)
  const client = convertOrpcClientToApiClient({
    label: "v1",
    count: 3,
    meta: null,
    todo: {},
  }) as unknown as { label: string; count: number; meta: null }
  assert.equal(client.label, "v1")
  assert.equal(client.count, 3)
  assert.equal(client.meta, null)
})

test("imbrication profonde (3 niveaux) : appel et rejet converti au fond", async () => {
  const client = convertOrpcClientToApiClient({
    a: {
      b: {
        c: async () => 42,
        fail: async () => {
          throw orpcLike()
        },
      },
    },
  }) as unknown as {
    a: { b: { c: () => Promise<number>; fail: () => Promise<unknown> } }
  }
  assert.equal(await client.a.b.c(), 42)
  const error = await client.a.b.fail().catch((e: unknown) => e)
  assert.ok(error instanceof ApiError)
  assert.equal(error.code, "NOT_FOUND")
})
