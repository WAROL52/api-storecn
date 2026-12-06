import assert from "node:assert/strict"
import { test } from "node:test"
import { QueryClient, type QueryKey } from "@tanstack/query-core"
import { apiProcedure, createApiClient, createApiContract, createApiStore } from "./index.ts"

interface Todo {
  readonly id: number
  readonly text: string
}

const contract = createApiContract({
  todo: {
    getAll: apiProcedure<undefined, Todo[]>(),
    delete: apiProcedure<{ id: number }, { id: number }>(),
  },
})

function setup(initial: readonly Todo[]) {
  const db: Todo[] = [...initial]
  const fail = new Set<number>()
  const gates = new Map<number, Promise<void>>()
  const counts = { list: 0, remove: 0 }

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const apiStore = createApiStore(contract)
  const model = apiStore.defineModel("todo", ({ api }) => ({
    getAll: api.getAll,
    remove: api.delete.customize({
      optimistic: (on, { selector }) => [on.getAll.remove(selector.matchKey("id"))],
    }),
  }))
  const client = createApiClient(contract, () => ({
    todo: {
      getAll: async () => {
        counts.list += 1
        return structuredClone(db)
      },
      delete: async ({ id }) => {
        counts.remove += 1
        await gates.get(id)
        if (fail.has(id)) throw new Error(`failure ${id}`)
        const index = db.findIndex((todo) => todo.id === id)
        if (index >= 0) db.splice(index, 1)
        return { id }
      },
    },
  }))
  const store = apiStore.createStore(client, { todo: model }, { queryClient })

  const stateOf = (key: QueryKey) => queryClient.getQueryState(key)
  return {
    client: queryClient,
    db,
    fail,
    gates,
    counts,
    getAll: store.todo.getAll,
    remove: store.todo.remove,
    stateOf,
  }
}

const initial: Todo[] = [
  { id: 1, text: "a" },
  { id: 2, text: "b" },
]

test("call remplit le cache, getCached le lit", async () => {
  const { getAll } = setup(initial)
  assert.equal(getAll.getCached(), undefined)
  assert.deepEqual(await getAll.call(), initial)
  assert.deepEqual(getAll.getCached(), initial)
})

test("call prend le cache s'il existe ; fetch va au réseau quand même", async () => {
  const { getAll, db, counts } = setup(initial)
  await getAll.call()
  await getAll.call()
  assert.equal(counts.list, 1)
  db.push({ id: 3, text: "c" })
  await getAll.fetch()
  assert.equal(counts.list, 2)
  assert.equal(getAll.getCached()?.length, 3)
})

test("mutation réussie : le groupe est invalidé à la fin", async () => {
  const { getAll, remove, db, stateOf } = setup(initial)
  await getAll.call()
  await remove.mutate({ input: { id: 1 } })
  assert.deepEqual(db, [{ id: 2, text: "b" }])
  assert.equal(stateOf(getAll.queryKey(undefined))?.isInvalidated, true)
})

test("une erreur seule restaure l'instantané", async () => {
  const { getAll, remove, fail, stateOf } = setup(initial)
  await getAll.call()
  fail.add(1)
  await assert.rejects(remove.mutate({ input: { id: 1 } }), /failure 1/)
  assert.deepEqual(getAll.getCached(), initial)
  assert.equal(stateOf(getAll.queryKey(undefined))?.isInvalidated, true)
})

test("une erreur pendant une autre mutation ne restaure pas, et n'invalide qu'à la fin", async () => {
  const { getAll, remove, fail, gates, stateOf } = setup(initial)
  await getAll.call()
  fail.add(1)
  let release = () => {}
  gates.set(2, new Promise<void>((resolve) => (release = resolve)))

  const a = remove.mutate({ input: { id: 1 } }).catch((error: unknown) => error)
  const b = remove.mutate({ input: { id: 2 } })
  await a

  // L'optimiste de B reste : A ne restaure pas tant que B est en vol.
  assert.deepEqual(getAll.getCached(), [])
  assert.equal(stateOf(getAll.queryKey(undefined))?.isInvalidated, false)

  release()
  await b
  assert.equal(stateOf(getAll.queryKey(undefined))?.isInvalidated, true)
})

test("customize retourne un nouvel endpoint ; invalidates [] désactive l'invalidation", async () => {
  const { getAll, remove, stateOf } = setup(initial)
  await getAll.call()
  const silent = remove.customize({ invalidates: [] })
  await silent.mutate({ input: { id: 1 } })
  assert.equal(stateOf(getAll.queryKey(undefined))?.isInvalidated, false)
  await remove.mutate({ input: { id: 2 } })
  assert.equal(stateOf(getAll.queryKey(undefined))?.isInvalidated, true)
})

test("les callbacks du store passent avant ceux de l'appelant, sans les écraser", async () => {
  const { client, getAll, remove, fail } = setup(initial)
  await getAll.call()
  fail.add(1)
  const seen: unknown[] = []
  const options = remove.mutationOptions({
    onError: () => {
      seen.push(getAll.getCached())
    },
    onSettled: () => {
      seen.push("settled")
    },
  })
  await assert.rejects(
    client.getMutationCache().build(client, options).execute({ id: 1 }),
    /failure 1/,
  )
  assert.deepEqual(seen, [initial, "settled"])
})

test("endpoint personnalisé : fn s'exécute à chaque call, getCached lit le dernier résultat", async () => {
  let runs = 0
  const apiStore = createApiStore(contract)
  const model = apiStore.defineModel("todo", ({ createEndpoint }) => ({
    count: createEndpoint<undefined, number>("count", () => {
      runs += 1
      return runs
    }),
  }))
  const store = apiStore.createStore(
    createApiClient(contract, () => ({
      todo: { getAll: async () => [], delete: async ({ id }) => ({ id }) },
    })),
    { todo: model },
  )
  assert.equal(store.todo.count.getCached(), undefined)
  assert.equal(await store.todo.count.call(), 1)
  assert.equal(await store.todo.count.call(), 2)
  assert.equal(runs, 2)
  assert.equal(store.todo.count.getCached(), 2)
})

test("endpoint personnalisé en erreur n'écrit rien dans le cache", async () => {
  const apiStore = createApiStore(contract)
  const model = apiStore.defineModel("todo", ({ createEndpoint }) => ({
    broken: createEndpoint<undefined, number>("broken", () => {
      throw new Error("boom")
    }),
  }))
  const store = apiStore.createStore(
    createApiClient(contract, () => ({
      todo: { getAll: async () => [], delete: async ({ id }) => ({ id }) },
    })),
    { todo: model },
  )
  await assert.rejects(store.todo.broken.call(), /boom/)
  assert.equal(store.todo.broken.getCached(), undefined)
})

test("invalidate(input) cible la clé exacte ; setData écrit la clé exacte", async () => {
  const { getAll, stateOf } = setup(initial)
  await getAll.call()
  getAll.setData(undefined, [{ id: 9, text: "z" }])
  assert.deepEqual(getAll.getCached(), [{ id: 9, text: "z" }])
  await getAll.invalidate()
  assert.equal(stateOf(getAll.queryKey(undefined))?.isInvalidated, true)
})

test("les endpoints retournés sont gelés", () => {
  const { getAll, remove } = setup(initial)
  assert.equal(Object.isFrozen(getAll), true)
  assert.equal(Object.isFrozen(remove), true)
})

test("la mutationKey est préfixée par le groupe", () => {
  const { remove } = setup(initial)
  assert.deepEqual(remove.mutationKey().slice(0, 1), ["todo"])
})

test("on.getAll : update, append et remove modifient le cache avant la réponse du serveur", async () => {
  const c = createApiContract({
    todo: {
      getAll: apiProcedure<undefined, Todo[]>(),
      edit: apiProcedure<{ id: number; text: string }, { ok: boolean }>(),
      add: apiProcedure<{ text: string }, { ok: boolean }>(),
      drop: apiProcedure<{ id: number }, { ok: boolean }>(),
    },
  })
  const list: Todo[] = [
    { id: 1, text: "a" },
    { id: 2, text: "b" },
  ]
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const serverCall = async () => {
    await gate
    return { ok: true }
  }
  const apiStore = createApiStore(c)
  const model = apiStore.defineModel("todo", ({ api }) => ({
    getAll: api.getAll,
    edit: api.edit.customize({
      optimistic: (on, { selector, updater }) => [
        on.getAll.update(selector.matchKey("id"), updater.mergeInput()),
      ],
    }),
    add: api.add.customize({
      optimistic: (on) => [on.getAll.append(({ text }) => ({ id: -1, text }))],
    }),
    drop: api.drop.customize({
      optimistic: (on, { selector }) => [on.getAll.remove(selector.matchKey("id"))],
    }),
  }))
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const store = apiStore.createStore(
    createApiClient(c, () => ({
      todo: {
        getAll: async () => structuredClone(list),
        edit: serverCall,
        add: serverCall,
        drop: serverCall,
      },
    })),
    { todo: model },
    { queryClient },
  )

  await store.todo.getAll.call()
  const pending = [
    store.todo.edit.mutate({ input: { id: 1, text: "A" } }),
    store.todo.add.mutate({ input: { text: "c" } }),
    store.todo.drop.mutate({ input: { id: 2 } }),
  ]
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(store.todo.getAll.getCached(), [
    { id: 1, text: "A" },
    { id: -1, text: "c" },
  ])
  release()
  await Promise.all(pending)
})

test("cancel et invalidate avec une entrée ciblent la clé exacte", async () => {
  const c = createApiContract({
    todo: {
      byId: apiProcedure<{ id: number }, Todo>(),
      getAll: apiProcedure<undefined, Todo[]>(),
      delete: apiProcedure<{ id: number }, { id: number }>(),
    },
  })
  const apiStore = createApiStore(c)
  const model = apiStore.defineModel("todo", ({ api }) => ({ ...api }))
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const store = apiStore.createStore(
    createApiClient(c, () => ({
      todo: {
        byId: async ({ id }) => ({ id, text: `t${id}` }),
        getAll: async () => [],
        delete: async ({ id }) => ({ id }),
      },
    })),
    { todo: model },
    { queryClient },
  )
  await store.todo.byId.call({ input: { id: 1 } })
  await store.todo.byId.call({ input: { id: 2 } })
  await store.todo.byId.cancel({ id: 1 })
  await store.todo.byId.invalidate({ id: 1 })
  assert.equal(queryClient.getQueryState(store.todo.byId.queryKey({ id: 1 }))?.isInvalidated, true)
  assert.equal(queryClient.getQueryState(store.todo.byId.queryKey({ id: 2 }))?.isInvalidated, false)
})

test("cancel sans entrée annule le groupe de la procédure sans toucher au cache", async () => {
  const { getAll } = setup(initial)
  await getAll.call()
  await getAll.cancel()
  assert.deepEqual(getAll.getCached(), initial)
})

test("une écriture optimiste sans cache ne crée rien", async () => {
  const c = createApiContract({
    todo: {
      getAll: apiProcedure<undefined, Todo[]>(),
      write: apiProcedure<{ id: number; text: string }, { ok: boolean }>(),
    },
  })
  const apiStore = createApiStore(c)
  const model = apiStore.defineModel("todo", ({ api }) => ({
    getAll: api.getAll,
    write: api.write.customize({
      optimistic: (on, { selector, updater }) => [
        on.getAll.append(({ text }) => ({ id: -1, text })),
        on.getAll.update(selector.matchKey("id"), updater.mergeInput()),
        on.getAll.remove(selector.matchKey("id")),
      ],
    }),
  }))
  const store = apiStore.createStore(
    createApiClient(c, () => ({
      todo: {
        getAll: async () => initial,
        write: async () => ({ ok: true }),
      },
    })),
    { todo: model },
    { queryClient: new QueryClient({ defaultOptions: { mutations: { retry: false } } }) },
  )
  await store.todo.write.mutate({ input: { id: 1, text: "x" } })
  assert.equal(store.todo.getAll.getCached(), undefined)
})

test("updater.custom remplace l'élément par le résultat de la fonction", async () => {
  const c = createApiContract({
    todo: {
      getAll: apiProcedure<undefined, Todo[]>(),
      shout: apiProcedure<{ id: number }, { ok: boolean }>(),
    },
  })
  const apiStore = createApiStore(c)
  const model = apiStore.defineModel("todo", ({ api }) => ({
    getAll: api.getAll,
    shout: api.shout.customize({
      optimistic: (on, { selector, updater }) => [
        on.getAll.update(
          selector.matchKey("id"),
          updater.custom((item) => ({ ...(item as Todo), text: "MAJ" })),
        ),
      ],
    }),
  }))
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const store = apiStore.createStore(
    createApiClient(c, () => ({
      todo: {
        getAll: async () => initial,
        shout: async () => ({ ok: true }),
      },
    })),
    { todo: model },
    { queryClient },
  )
  await store.todo.getAll.call()
  await store.todo.shout.mutate({ input: { id: 1 } })
  assert.deepEqual(store.todo.getAll.getCached()?.[0], { id: 1, text: "MAJ" })
  assert.equal(
    queryClient.getQueryState(store.todo.getAll.queryKey(undefined))?.isInvalidated,
    true,
  )
})

test("un élément de liste qui n'est pas un objet reste traité sans erreur", async () => {
  const c = createApiContract({
    todo: {
      getAll: apiProcedure<undefined, unknown[]>(),
      edit: apiProcedure<{ text: string }, { ok: boolean }>(),
    },
  })
  const list: unknown[] = [null, { id: 1, text: "a" }]
  const apiStore = createApiStore(c)
  const model = apiStore.defineModel("todo", ({ api }) => ({
    getAll: api.getAll,
    edit: api.edit.customize({
      optimistic: (on, { updater }) => [on.getAll.update(() => true, updater.mergeInput())],
    }),
  }))
  const store = apiStore.createStore(
    createApiClient(c, () => ({
      todo: { getAll: async () => list, edit: async () => ({ ok: true }) },
    })),
    { todo: model },
    { queryClient: new QueryClient({ defaultOptions: { mutations: { retry: false } } }) },
  )
  await store.todo.getAll.call()
  await store.todo.edit.mutate({ input: { text: "x" } })
  assert.deepEqual(store.todo.getAll.getCached(), [{ text: "x" }, { id: 1, text: "x" }])
})

test("une erreur levée par optimistic lui-même : l'erreur remonte et l'état reste utilisable", async () => {
  const c = createApiContract({
    todo: {
      getAll: apiProcedure<undefined, Todo[]>(),
      touch: apiProcedure<{ id: number }, { id: number }>(),
    },
  })
  const apiStore = createApiStore(c)
  const model = apiStore.defineModel("todo", ({ api }) => ({
    getAll: api.getAll,
    broken: api.touch.customize({
      optimistic: () => {
        throw new Error("optimistic")
      },
    }),
    touch: api.touch,
  }))
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const store = apiStore.createStore(
    createApiClient(c, () => ({
      todo: {
        getAll: async () => structuredClone(initial),
        touch: async ({ id }) => ({ id }),
      },
    })),
    { todo: model },
    { queryClient },
  )

  await store.todo.getAll.call()
  await assert.rejects(store.todo.broken.mutate({ input: { id: 1 } }), /optimistic/)

  // Pas d'état bloqué : une mutation normale suivante invalide le groupe.
  await store.todo.touch.mutate({ input: { id: 2 } })
  assert.equal(
    queryClient.getQueryState(store.todo.getAll.queryKey(undefined))?.isInvalidated,
    true,
  )
})

test("endpoint personnalisé : invalidate et cancel sans entrée visent le nom, avec entrée la clé exacte", async () => {
  const apiStore = createApiStore(contract)
  const model = apiStore.defineModel("todo", ({ createEndpoint }) => ({
    scale: createEndpoint<number | undefined, number>("scale", (n) => (n ?? 0) * 2),
  }))
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const store = apiStore.createStore(
    createApiClient(contract, () => ({
      todo: { getAll: async () => [], delete: async ({ id }) => ({ id }) },
    })),
    { todo: model },
    { queryClient },
  )
  const key = (n: number) => ["todo", "scale", { input: n }]
  await store.todo.scale.call({ input: 1 })
  await store.todo.scale.call({ input: 2 })
  await store.todo.scale.invalidate(1)
  assert.equal(queryClient.getQueryState(key(1))?.isInvalidated, true)
  assert.equal(queryClient.getQueryState(key(2))?.isInvalidated, false)
  await store.todo.scale.cancel()
  await store.todo.scale.invalidate()
  assert.equal(queryClient.getQueryState(key(2))?.isInvalidated, true)
})
