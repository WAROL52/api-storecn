import assert from "node:assert/strict"
import { test } from "node:test"
import type { AnyContractRouter } from "@orpc/contract"
import { oc } from "@orpc/contract"
import { createRouterClient, implement } from "@orpc/server"
import { z } from "zod"
import { createApiClient, createApiStore } from "./index.ts"
import { convertOrpcClientToApiClient, convertOrpcContractToApiContract } from "./orpc.ts"

const todoSchema = z.object({ id: z.number(), text: z.string(), done: z.boolean() })

const orpcContract = {
  todo: {
    getAll: oc.output(z.array(todoSchema)),
    create: oc.input(z.object({ text: z.string().min(1) })).output(todoSchema),
    delete: oc.input(z.object({ id: z.number() })).output(z.object({ id: z.number() })),
  },
}

const apiContract = convertOrpcContractToApiContract(orpcContract)

// Serveur en mémoire, branché sur le vrai routeur oRPC (validation Zod comprise).
function serverRouter(seed: z.infer<typeof todoSchema>[]) {
  const db = [...seed]
  let nextId = db.length + 1
  const os = implement(orpcContract)
  return os.router({
    todo: {
      getAll: os.todo.getAll.handler(() => structuredClone(db)),
      create: os.todo.create.handler(({ input }) => {
        const todo = { id: nextId, text: input.text, done: false }
        nextId += 1
        db.push(todo)
        return todo
      }),
      delete: os.todo.delete.handler(({ input }) => {
        const index = db.findIndex((todo) => todo.id === input.id)
        if (index >= 0) db.splice(index, 1)
        return { id: input.id }
      }),
    },
  })
}

function orpcApiStore(seed: z.infer<typeof todoSchema>[]) {
  const client = createRouterClient(serverRouter(seed))
  const apiClient = createApiClient(apiContract, () => convertOrpcClientToApiClient(client))
  const apiStore = createApiStore(apiContract)
  const todoModel = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
  return apiStore.createStore(apiClient, { todo: todoModel })
}

const seed = [
  { id: 1, text: "a", done: false },
  { id: 2, text: "b", done: true },
]

test("getAll (query) lit le serveur oRPC, puis le cache", async () => {
  const store = orpcApiStore(seed)
  assert.deepEqual(await store.todo.getAll.call(), seed)
  assert.deepEqual(store.todo.getAll.getCached(), seed)
  assert.equal(typeof store.todo.getAll.fetch, "function")
})

test("create (mutation) passe par oRPC ; fetch relit le serveur", async () => {
  const store = orpcApiStore(seed)
  await store.todo.getAll.call()
  const created = await store.todo.create.mutate({ input: { text: "c" } })
  assert.equal(created.id, 3)
  assert.equal((await store.todo.getAll.fetch()).length, 3)
})

test("la validation Zod d'oRPC remonte jusqu'à l'appelant", async () => {
  const store = orpcApiStore(seed)
  await assert.rejects(store.todo.create.mutate({ input: { text: "" } }))
})

test("chaque procédure expose lecture et écriture, sans kind", () => {
  const store = orpcApiStore(seed)
  assert.equal(typeof store.todo.create.queryOptions, "function")
  assert.equal(typeof store.todo.create.mutationOptions, "function")
  assert.equal(typeof store.todo.getAll.mutationOptions, "function")
})

test("une procédure oRPC mal formée est refusée à la conversion", () => {
  assert.throws(
    () => convertOrpcContractToApiContract({ todo: { getAll: {} } } as never),
    /is not an oRPC procedure/,
  )
})

test("un groupe qui n'est pas un routeur oRPC est refusé à la conversion", () => {
  assert.throws(
    () => convertOrpcContractToApiContract({ todo: 42 } as never),
    /is not an oRPC router/,
  )
})

test("le contrat converti expose les procédures du routeur oRPC", () => {
  assert.deepEqual(Object.keys(apiContract.todo).sort(), ["create", "delete", "getAll"])
})

test("un groupe client qui est une fonction (proxy oRPC réel) reste résolu", async () => {
  // Le client oRPC réel rend chaque groupe sous forme de fonction, pas d'objet.
  const group = Object.assign(() => undefined, {
    getAll: async (_input: unknown) => seed,
    create: async (_input: unknown) => ({ id: 3, text: "c", done: false }),
    delete: async (_input: unknown) => ({ id: 1 }),
  })
  const apiClient = createApiClient(apiContract, () =>
    convertOrpcClientToApiClient({ todo: group }),
  )
  const apiStore = createApiStore(apiContract)
  const todoModel = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
  const store = apiStore.createStore(apiClient, { todo: todoModel })
  assert.deepEqual(await store.todo.getAll.call(), seed)
})

test("un contrat mixte (groupes + singletons top-level) convertit les groupes et exclut les singletons", () => {
  const mixedContract = {
    healthCheck: oc.output(z.object({ ok: z.boolean() })),
    todo: {
      getAll: oc.output(z.array(todoSchema)),
      create: oc
        .errors({ CONFLICT: { message: "Conflict" } })
        .input(z.object({ text: z.string() }))
        .output(todoSchema),
    },
    privateData: oc.output(z.object({ secret: z.string() })),
  }

  const converted = convertOrpcContractToApiContract(mixedContract)

  // Singletons exclus (ce ne sont pas des groupes api-store).
  assert.deepEqual(Object.keys(converted).sort(), ["todo"])
  assert.equal("healthCheck" in converted, false)
  assert.equal("privateData" in converted, false)

  // Groupes normaux présents avec leurs codes d'erreur.
  assert.deepEqual(Object.keys(converted.todo).sort(), ["create", "getAll"])
  assert.deepEqual(converted.todo.getAll["~errors"], [])
  assert.deepEqual(converted.todo.create["~errors"], ["CONFLICT"])

  // Le contrat converti reste utilisable par le store (cas todo seul toujours OK).
  const apiStore = createApiStore(converted)
  const todoModel = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
  assert.throws(
    // @ts-expect-error un singleton exclu n'est pas un groupe du contrat converti
    () => apiStore.defineModel("healthCheck", () => ({})),
    /does not exist in the contract/,
  )
  void todoModel
})

test("une procédure sans errorMap expose des codes vides (pas de throw)", () => {
  const contractWithoutErrorMap = {
    todo: {
      // Procédure oRPC valide (meta ~orpc présente) mais sans errorMap.
      getAll: { "~orpc": { route: { method: "GET", path: "/todo" } } },
    },
  }

  const converted = convertOrpcContractToApiContract(
    contractWithoutErrorMap as never,
  ) as unknown as { todo: { getAll: { "~errors": string[] } } }
  assert.deepEqual(converted.todo.getAll["~errors"], [])
})

test("une meta ~orpc invalide (non-record) est refusée clairement", () => {
  const bad = {
    todo: {
      getAll: { "~orpc": "nope" },
    },
  }
  assert.throws(
    () => convertOrpcContractToApiContract(bad as unknown as AnyContractRouter),
    /oRPC procedure metadata is missing or invalid/,
  )
})
