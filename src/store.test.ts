import assert from "node:assert/strict"
import { test } from "node:test"
import { QueryClient } from "@tanstack/query-core"
import {
  apiProcedure,
  createApiClient,
  createApiContract,
  createApiSlice,
  createApiStore,
  queryClientOf,
} from "./index.ts"

interface Todo {
  readonly id: number
  readonly text: string
  readonly done: boolean
}

const contract = createApiContract({
  todo: {
    getAll: apiProcedure<undefined, Todo[]>(),
    delete: apiProcedure<{ id: number }, { id: number }>(),
  },
  user: {
    me: apiProcedure<undefined, { name: string }>(),
  },
})

const apiStore = createApiStore(contract)

const initial: Todo[] = [
  { id: 1, text: "a", done: false },
  { id: 2, text: "b", done: true },
]

function memoryClient(db: Todo[]) {
  return createApiClient(contract, () => ({
    todo: {
      getAll: async () => structuredClone(db),
      delete: async ({ id }) => {
        const index = db.findIndex((todo) => todo.id === id)
        if (index >= 0) db.splice(index, 1)
        return { id }
      },
    },
    user: { me: async () => ({ name: "ada" }) },
  }))
}

const todoModel = apiStore.defineModel("todo", ({ api, createEndpoint }) => {
  const countOpen = createEndpoint<undefined, number>("countOpen", async () => {
    const todos = await api.getAll.call()
    return todos.filter((todo) => !todo.done).length
  })
  const openTodos = createEndpoint(api.getAll, {
    select: (todos) => todos.filter((todo) => !todo.done),
  })
  return { ...api, countOpen, openTodos }
})

test("createStore expose les endpoints du modèle, liés au client", async () => {
  const store = apiStore.createStore(memoryClient([...initial]), { todo: todoModel })
  assert.deepEqual(await store.todo.getAll.call(), initial)
  assert.equal(await store.todo.countOpen.call(), 1)
})

test("une mutation passe par le client du store ; fetch relit le serveur", async () => {
  const db = [...initial]
  const store = apiStore.createStore(memoryClient(db), { todo: todoModel })
  await store.todo.getAll.call()
  await store.todo.delete.mutate({ input: { id: 1 } })
  assert.equal((await store.todo.getAll.fetch()).length, 1)
})

test("deux stores ont des caches séparés", async () => {
  const a = apiStore.createStore(memoryClient([...initial]), { todo: todoModel })
  const b = apiStore.createStore(memoryClient([]), { todo: todoModel })
  await a.todo.getAll.call()
  assert.equal(b.todo.getAll.getCached(), undefined)
})

test("options.queryClient est utilisé tel quel", () => {
  const queryClient = new QueryClient()
  const store = apiStore.createStore(memoryClient([]), { todo: todoModel }, { queryClient })
  assert.equal(queryClientOf(store), queryClient)
})

test("la fabrique tourne une fois par store, jamais à defineModel", () => {
  let runs = 0
  const model = apiStore.defineModel("todo", ({ api }) => {
    runs += 1
    return { ...api }
  })
  assert.equal(runs, 0)
  apiStore.createStore(memoryClient([]), { todo: model })
  apiStore.createStore(memoryClient([]), { todo: model })
  assert.equal(runs, 2)
})

test("createTempId compte par store", () => {
  const model = apiStore.defineModel("todo", ({ createTempId }) => ({ next: createTempId }))
  const a = apiStore.createStore(memoryClient([]), { todo: model })
  const b = apiStore.createStore(memoryClient([]), { todo: model })
  assert.equal(a.todo.next(), -1)
  assert.equal(a.todo.next(), -2)
  assert.equal(b.todo.next(), -1)
})

test("un endpoint personnalisé ne reprend pas le nom d'une procédure du contrat", () => {
  const model = apiStore.defineModel("todo", ({ createEndpoint }) => ({
    getAll: createEndpoint<undefined, number>("getAll", () => 0),
  }))
  assert.throws(() => apiStore.createStore(memoryClient([]), { todo: model }), /"getAll"/)
})

test("deux endpoints personnalisés du même nom sont refusés", () => {
  const model = apiStore.defineModel("todo", ({ createEndpoint }) => ({
    a: createEndpoint<undefined, number>("x", () => 0),
    b: createEndpoint<undefined, number>("x", () => 1),
  }))
  assert.throws(() => apiStore.createStore(memoryClient([]), { todo: model }), /"x"/)
})

test("createApiClient refuse un client qui ne fournit pas toutes les procédures", () => {
  const incomplete = {
    todo: { getAll: async () => initial },
    user: { me: async () => ({ name: "ada" }) },
  }
  assert.throws(() => {
    // @ts-expect-error : « delete » manque, le contrat l'exige
    return createApiClient(contract, () => incomplete)
  }, /todo\.delete/)
})

test("erreurs de type : groupe inconnu, mutation sans fetch", () => {
  assert.throws(() => {
    // @ts-expect-error : « nope » n'est pas un groupe du contrat
    return apiStore.defineModel("nope", () => ({}))
  }, /nope/)
  assert.throws(() => {
    // @ts-expect-error : une clé de models doit être un groupe du contrat
    return apiStore.createStore(memoryClient([]), { nope: todoModel })
  }, /nope/)
})

test("vue dérivée : lit le cache du parent, pas le serveur", async () => {
  const db = [...initial]
  const store = apiStore.createStore(memoryClient(db), { todo: todoModel })
  assert.equal(store.todo.openTodos.getCached(), undefined)
  await store.todo.openTodos.call()
  db.push({ id: 3, text: "c", done: false })
  assert.equal(store.todo.openTodos.getCached()?.length, 1)
  await store.todo.getAll.fetch()
  assert.equal(store.todo.openTodos.getCached()?.length, 2)
})

test("vue dérivée : le setData du parent se voit dans la vue", () => {
  const store = apiStore.createStore(memoryClient([]), { todo: todoModel })
  store.todo.getAll.setData(undefined, [...initial, { id: 3, text: "c", done: false }])
  assert.equal(store.todo.openTodos.getCached()?.length, 2)
})

test("vue dérivée : queryOptions partage la clé du parent et porte select", () => {
  const store = apiStore.createStore(memoryClient([]), { todo: todoModel })
  const options = store.todo.openTodos.queryOptions()
  assert.deepEqual(options.queryKey, store.todo.getAll.queryKey(undefined))
  assert.equal(typeof options.select, "function")
})

test("vue dérivée : gelée, sans fetch", () => {
  const store = apiStore.createStore(memoryClient([]), { todo: todoModel })
  assert.equal(Object.isFrozen(store.todo.openTodos), true)
  assert.throws(() => {
    // @ts-expect-error : une vue dérivée n'expose pas fetch
    return store.todo.openTodos.fetch()
  })
})

test("createState dans la fabrique : une valeur par store, modifiable par set", () => {
  const model = apiStore.defineModel("todo", ({ createState }) => ({ filter: createState("all") }))
  const a = apiStore.createStore(memoryClient([]), { todo: model })
  const b = apiStore.createStore(memoryClient([]), { todo: model })
  a.todo.filter.set("done")
  assert.equal(a.todo.filter.value, "done")
  assert.equal(b.todo.filter.value, "all")
})

test("createApiSlice : un groupe fourni par tranche, vérifié par createApiClient", async () => {
  const todoSlice = createApiSlice(contract.todo, () => ({
    getAll: async () => structuredClone(initial),
    delete: async ({ id }) => ({ id }),
  }))
  const client = createApiClient(contract, () => ({
    todo: todoSlice,
    user: { me: async () => ({ name: "ada" }) },
  }))
  assert.deepEqual(await client.todo.getAll(undefined), initial)
  assert.deepEqual(await client.todo.delete({ id: 2 }), { id: 2 })
})

test("createStore refuse un modèle rangé sous une autre clé", () => {
  const userModel = apiStore.defineModel("user", ({ api }) => ({ ...api }))
  assert.throws(
    () => apiStore.createStore(memoryClient([]), { todo: userModel } as never),
    /holds the model of group "user"/,
  )
})

test("queryClientOf refuse un objet qui n'est pas un store", () => {
  assert.throws(() => queryClientOf({}), /is not a store/)
})

test("createEndpoint refuse les arguments qui ne sont ni (nom, fn) ni (vue, { select })", () => {
  const model = apiStore.defineModel("todo", ({ api, createEndpoint }) => {
    assert.throws(() => createEndpoint(42 as never, { select: () => 0 } as never), /expects/)
    assert.throws(() => createEndpoint(api.getAll, {} as never), /expects/)
    return { ...api }
  })
  apiStore.createStore(memoryClient([]), { todo: model })
})
