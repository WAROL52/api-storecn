import assert from "node:assert/strict"
import { test } from "node:test"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import {
  apiProcedure,
  createApiClient,
  createApiContract,
  createApiStore,
  queryClientOf,
} from "./index.ts"
import { StoreProvider, useSignalValue, useStore } from "./react.ts"
import { createState } from "./state.ts"

interface Todo {
  readonly id: number
  readonly text: string
}

const contract = createApiContract({
  todo: { getAll: apiProcedure<undefined, Todo[]>() },
})
const apiStore = createApiStore(contract)
const todoModel = apiStore.defineModel("todo", ({ api }) => ({ ...api }))

function makeStore() {
  const client = createApiClient(contract, () => ({
    todo: { getAll: async () => [{ id: 1, text: "a" }] },
  }))
  return apiStore.createStore(client, { todo: todoModel })
}

test("StoreProvider fournit le QueryClient du store à useQueryClient", () => {
  const store = makeStore()
  function Probe() {
    const queryClient = useQueryClient()
    return createElement("span", null, String(queryClient === queryClientOf(store)))
  }
  const html = renderToString(createElement(StoreProvider, { store }, createElement(Probe)))
  assert.equal(html, "<span>true</span>")
})

test("useStore lit le store fourni par StoreProvider", () => {
  const store = makeStore()
  function Probe() {
    const s = useStore<typeof store>()
    return createElement("span", null, s.todo.getAll.queryKey(undefined).slice(0, 2).join("/"))
  }
  const html = renderToString(createElement(StoreProvider, { store }, createElement(Probe)))
  assert.equal(html, "<span>todo/getAll</span>")
})

test("useQuery avec queryOptions lit le cache du store", () => {
  const store = makeStore()
  store.todo.getAll.setData(undefined, [{ id: 7, text: "cached" }])
  function List() {
    const s = useStore<typeof store>()
    const query = useQuery(s.todo.getAll.queryOptions())
    return createElement("span", null, String(query.data?.[0]?.text))
  }
  const html = renderToString(createElement(StoreProvider, { store }, createElement(List)))
  assert.equal(html, "<span>cached</span>")
})

test("useStore hors StoreProvider est refusé", () => {
  function Probe() {
    useStore()
    return null
  }
  assert.throws(() => renderToString(createElement(Probe)), /StoreProvider/)
})

test("useSignalValue rend la valeur initiale de l'état", () => {
  const filter = createState("done")
  function View() {
    return createElement("span", null, useSignalValue(filter))
  }
  assert.equal(renderToString(createElement(View)), "<span>done</span>")
})
