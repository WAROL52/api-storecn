import assert from "node:assert/strict"
import { test } from "node:test"
import { QueryClient, type QueryKey } from "@tanstack/query-core"
import {
  type ApiSource,
  createCustomEndpoint,
  createEndpoint,
  type GroupContext,
} from "./endpoint.ts"

interface Todo {
  readonly id: number
  readonly text: string
}

function setup(initial: readonly Todo[]) {
  const db: Todo[] = [...initial]
  const fail = new Set<number>()
  const gates = new Map<number, Promise<void>>()
  const counts = { list: 0, remove: 0 }

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const group: GroupContext = {
    name: "todo",
    queryClient: client,
    state: { inFlight: 0 },
    procedures: ["getAll"],
  }

  const listSource: ApiSource<undefined, Todo[]> = {
    procedure: "getAll",
    call: async () => {
      counts.list += 1
      return structuredClone(db)
    },
  }
  const removeSource: ApiSource<{ id: number }, { id: number }> = {
    procedure: "delete",
    call: async ({ id }) => {
      counts.remove += 1
      await gates.get(id)
      if (fail.has(id)) throw new Error(`failure ${id}`)
      const index = db.findIndex((todo) => todo.id === id)
      if (index >= 0) db.splice(index, 1)
      return { id }
    },
  }

  const getAll = createEndpoint(listSource, group)
  const remove = createEndpoint<{ id: number }, { id: number }, { getAll: Todo[] }>(
    removeSource,
    group,
    {
      optimistic: (on, { selector }) => [on.getAll.remove(selector.matchKey("id"))],
    },
  )
  const stateOf = (key: QueryKey) => client.getQueryState(key)
  return { client, group, db, fail, gates, counts, getAll, remove, stateOf }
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
  const { group } = setup(initial)
  let runs = 0
  const count = createCustomEndpoint<undefined, number>(
    "count",
    () => {
      runs += 1
      return runs
    },
    group,
  )
  assert.equal(count.getCached(), undefined)
  assert.equal(await count.call(), 1)
  assert.equal(await count.call(), 2)
  assert.equal(runs, 2)
  assert.equal(count.getCached(), 2)
})

test("endpoint personnalisé en erreur n'écrit rien dans le cache", async () => {
  const { group } = setup(initial)
  const broken = createCustomEndpoint<undefined, number>(
    "broken",
    () => {
      throw new Error("boom")
    },
    group,
  )
  await assert.rejects(broken.call(), /boom/)
  assert.equal(broken.getCached(), undefined)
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
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const group: GroupContext = {
    name: "todo",
    queryClient: client,
    state: { inFlight: 0 },
    procedures: ["getAll"],
  }
  const list: Todo[] = [
    { id: 1, text: "a" },
    { id: 2, text: "b" },
  ]
  const getAll = createEndpoint<undefined, Todo[]>(
    { procedure: "getAll", call: async () => structuredClone(list) },
    group,
  )
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const serverCall = async () => {
    await gate
    return { ok: true }
  }
  type Queries = { getAll: Todo[] }
  const edit = createEndpoint<{ id: number; text: string }, unknown, Queries>(
    { procedure: "edit", call: serverCall },
    group,
    {
      optimistic: (on, { selector, updater }) => [
        on.getAll.update(selector.matchKey("id"), updater.mergeInput()),
      ],
    },
  )
  const add = createEndpoint<{ text: string }, unknown, Queries>(
    { procedure: "add", call: serverCall },
    group,
    { optimistic: (on) => [on.getAll.append(({ text }) => ({ id: -1, text }))] },
  )
  const drop = createEndpoint<{ id: number }, unknown, Queries>(
    { procedure: "drop", call: serverCall },
    group,
    { optimistic: (on, { selector }) => [on.getAll.remove(selector.matchKey("id"))] },
  )

  await getAll.call()
  const pending = [
    edit.mutate({ input: { id: 1, text: "A" } }),
    add.mutate({ input: { text: "c" } }),
    drop.mutate({ input: { id: 2 } }),
  ]
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(getAll.getCached(), [
    { id: 1, text: "A" },
    { id: -1, text: "c" },
  ])
  release()
  await Promise.all(pending)
})

test("cancel et invalidate avec une entrée ciblent la clé exacte", async () => {
  const { client, group } = setup(initial)
  const byId = createEndpoint<{ id: number }, Todo>(
    { procedure: "byId", call: async ({ id }) => ({ id, text: `t${id}` }) },
    group,
  )
  await byId.call({ input: { id: 1 } })
  await byId.call({ input: { id: 2 } })
  await byId.cancel({ id: 1 })
  await byId.invalidate({ id: 1 })
  assert.equal(client.getQueryState(byId.queryKey({ id: 1 }))?.isInvalidated, true)
  assert.equal(client.getQueryState(byId.queryKey({ id: 2 }))?.isInvalidated, false)
})

test("cancel sans entrée annule le groupe de la procédure sans toucher au cache", async () => {
  const { getAll } = setup(initial)
  await getAll.call()
  await getAll.cancel()
  assert.deepEqual(getAll.getCached(), initial)
})

test("une écriture optimiste sans cache ne crée rien", async () => {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const group: GroupContext = {
    name: "todo",
    queryClient: client,
    state: { inFlight: 0 },
    procedures: ["getAll"],
  }
  const getAll = createEndpoint<undefined, Todo[]>(
    { procedure: "getAll", call: async () => initial },
    group,
  )
  type Queries = { getAll: Todo[] }
  const write = createEndpoint<{ id: number; text: string }, unknown, Queries>(
    { procedure: "write", call: async () => ({ ok: true }) },
    group,
    {
      optimistic: (on, { selector, updater }) => [
        on.getAll.append(({ text }) => ({ id: -1, text })),
        on.getAll.update(selector.matchKey("id"), updater.mergeInput()),
        on.getAll.remove(selector.matchKey("id")),
      ],
    },
  )
  await write.mutate({ input: { id: 1, text: "x" } })
  assert.equal(getAll.getCached(), undefined)
})

test("updater.custom remplace l'élément par le résultat de la fonction", async () => {
  const { client, group } = setup(initial)
  const getAll = createEndpoint<undefined, Todo[]>(
    { procedure: "getAll", call: async () => initial },
    group,
  )
  type Queries = { getAll: Todo[] }
  const shout = createEndpoint<{ id: number }, unknown, Queries>(
    { procedure: "shout", call: async () => ({ ok: true }) },
    group,
    {
      optimistic: (on, { selector, updater }) => [
        on.getAll.update(
          selector.matchKey("id"),
          updater.custom((item) => ({ ...(item as Todo), text: "MAJ" })),
        ),
      ],
    },
  )
  await getAll.call()
  await shout.mutate({ input: { id: 1 } })
  assert.deepEqual(getAll.getCached()?.[0], { id: 1, text: "MAJ" })
  assert.equal(client.getQueryState(getAll.queryKey(undefined))?.isInvalidated, true)
})

test("un élément de liste qui n'est pas un objet reste traité sans erreur", async () => {
  const { group } = setup(initial)
  const list: unknown[] = [null, { id: 1, text: "a" }]
  const getAll = createEndpoint<undefined, Todo[]>(
    { procedure: "getAll", call: async () => list as Todo[] },
    group,
  )
  type Queries = { getAll: Todo[] }
  const edit = createEndpoint<{ text: string }, unknown, Queries>(
    { procedure: "edit", call: async () => ({ ok: true }) },
    group,
    {
      optimistic: (on, { updater }) => [on.getAll.update(() => true, updater.mergeInput())],
    },
  )
  await getAll.call()
  await edit.mutate({ input: { text: "x" } })
  assert.deepEqual(getAll.getCached(), [{ text: "x" }, { id: 1, text: "x" }])
})

test("une erreur levée par optimistic lui-même : l'erreur remonte, rien n'est restauré", async () => {
  const { group } = setup(initial)
  const broken = createEndpoint<{ id: number }, { id: number }>(
    { procedure: "touch", call: async ({ id }) => ({ id }) },
    group,
    {
      optimistic: () => {
        throw new Error("optimistic")
      },
    },
  )
  await assert.rejects(broken.mutate({ input: { id: 1 } }), /optimistic/)
  assert.equal(group.state.inFlight, 0)
})

test("endpoint personnalisé : invalidate et cancel sans entrée visent le nom, avec entrée la clé exacte", async () => {
  const { client, group } = setup(initial)
  const scale = createCustomEndpoint<number | undefined, number>(
    "scale",
    (n) => (n ?? 0) * 2,
    group,
  )
  const key = (n: number) => ["todo", "scale", { input: n }]
  await scale.call({ input: 1 })
  await scale.call({ input: 2 })
  await scale.invalidate(1)
  assert.equal(client.getQueryState(key(1))?.isInvalidated, true)
  assert.equal(client.getQueryState(key(2))?.isInvalidated, false)
  await scale.cancel()
  await scale.invalidate()
  assert.equal(client.getQueryState(key(2))?.isInvalidated, true)
})
