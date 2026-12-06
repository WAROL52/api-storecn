// Prouve que les exemples de site/guide/ssr.md font ce qu'ils disent.
// Les blocs titrés src/ssr/* sont extraits du markdown, écrits dans site/.exemples
// (même dossier que docs:check) et exécutés ici. Le fetch est remplacé par un faux.
import assert from "node:assert/strict"
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { after, before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { environmentManager, QueryCache } from "@tanstack/query-core"
import { renderToString } from "react-dom/server"
import ts from "typescript"

const racine = resolve(import.meta.dirname, "..")
const bac = join(racine, "site", ".exemples", "ssr-guide")

interface Todo {
  id: number
  text: string
  done: boolean
}
interface QueryClientLike {
  getQueryData(key: readonly unknown[]): unknown
  prefetchQuery(options: {
    queryKey: readonly unknown[]
    queryFn: () => Promise<unknown>
  }): Promise<void>
  getDefaultOptions(): { queries?: { staleTime?: number } }
}
interface DehydratedLike {
  queries: { queryKey: readonly unknown[]; state: { status: string; data?: unknown } }[]
}
interface QueryClientModule {
  makeQueryClient(): QueryClientLike
  getQueryClient(): QueryClientLike
}
interface PrefetchModule {
  renderTodosState(): Promise<DehydratedLike>
  todosKey: readonly unknown[]
  fetchTodos(): Promise<Todo[]>
}
interface StreamedModule {
  renderStreamedTodosState(): DehydratedLike
}
interface BrowserModule {
  restoreState(state: DehydratedLike): QueryClientLike
}
interface AppModule {
  TodosPage(): Promise<unknown>
}

// 1. Extraire les blocs titrés src/ssr/* du guide, et les écrire comme le fait docs:check.
const guide = readFileSync(join(racine, "site", "guide", "ssr.md"), "utf8")
const blocs = [...guide.matchAll(/```(tsx?) \[(src\/ssr\/[^\]]+)\]\n([\s\S]*?)```/g)]

before(() => {
  rmSync(bac, { recursive: true, force: true })
  for (const [, langue, chemin, corps] of blocs) {
    const cible = join(bac, (chemin ?? "").replace(/\.tsx$/, ".ts"))
    mkdirSync(dirname(cible), { recursive: true })
    // Un .tsx est transpilé en JavaScript (JSX → appels React), qui s'exécute comme un .ts.
    const code =
      langue === "tsx"
        ? ts.transpileModule(corps ?? "", {
            compilerOptions: {
              jsx: ts.JsxEmit.ReactJSX,
              module: ts.ModuleKind.ESNext,
              target: ts.ScriptTarget.ES2022,
            },
          }).outputText
        : (corps ?? "")
    writeFileSync(cible, code)
  }
})
// Les queries gardent un minuteur de gcTime (5 min) : on retient les caches créés par les
// exemples, et on les vide à la fin, sinon node attend ces minuteurs avant de se terminer.
const caches = new Set<QueryCache>()
const construire = QueryCache.prototype.build
before(() => {
  QueryCache.prototype.build = function (this: QueryCache, ...args: Parameters<typeof construire>) {
    caches.add(this)
    return construire.apply(this, args)
  } as typeof construire
})
after(() => {
  QueryCache.prototype.build = construire
  for (const cache of caches) cache.clear()
  rmSync(bac, { recursive: true, force: true })
})

async function charger<T>(nom: string): Promise<T> {
  // Un .tsx est écrit en .ts (JavaScript transpilé) : on importe le même nom de base.
  const fichier = nom.replace(/\.tsx$/, ".ts")
  return (await import(pathToFileURL(join(bac, "src", "ssr", fichier)).href)) as T
}

// Faux fetch : compte les appels, et répond avec une liste de tâches.
let appels = 0
let reponse: () => Promise<Response> = async () =>
  Response.json([{ id: 1, text: "Buy milk", done: false }])
const vraiFetch = globalThis.fetch
function fauxFetch() {
  appels = 0
  globalThis.fetch = (async () => {
    appels += 1
    return reponse()
  }) as typeof fetch
}
after(() => {
  globalThis.fetch = vraiFetch
})

// Simule le navigateur : environmentManager.setIsServer remplace la détection par window.
function dansNavigateur<T>(fn: () => T): T {
  environmentManager.setIsServer(() => false)
  try {
    return fn()
  } finally {
    environmentManager.setIsServer(() => true)
  }
}

test("query-client : makeQueryClient fixe staleTime à 60 s", async () => {
  const { makeQueryClient } = await charger<QueryClientModule>("query-client.ts")
  assert.equal(makeQueryClient().getDefaultOptions().queries?.staleTime, 60 * 1000)
})

test("query-client : sur le serveur, chaque appel donne un cache neuf", async () => {
  const { getQueryClient } = await charger<QueryClientModule>("query-client.ts")
  assert.notEqual(getQueryClient(), getQueryClient())
})

test("query-client : dans le navigateur, un seul cache partagé", async () => {
  const { getQueryClient } = await charger<QueryClientModule>("query-client.ts")
  dansNavigateur(() => assert.equal(getQueryClient(), getQueryClient()))
})

test("prefetch : la donnée part dans l'état déshydraté", async () => {
  fauxFetch()
  const { renderTodosState, todosKey, fetchTodos } = await charger<PrefetchModule>("prefetch.ts")
  const etat = await renderTodosState()
  assert.equal(appels, 1)
  assert.equal(etat.queries.length, 1)
  assert.deepEqual(etat.queries[0]?.queryKey, todosKey)
  assert.deepEqual(etat.queries[0]?.state.data, await fetchTodos())
})

test("prefetch : une requête en erreur n'est pas déshydratée", async () => {
  fauxFetch()
  reponse = async () => {
    throw new Error("réseau coupé")
  }
  try {
    const { renderTodosState } = await charger<PrefetchModule>("prefetch.ts")
    assert.deepEqual((await renderTodosState()).queries, [])
  } finally {
    reponse = async () => Response.json([{ id: 1, text: "Buy milk", done: false }])
  }
})

test("browser : hydrate remet les données, sans nouvelle requête", async () => {
  fauxFetch()
  const { renderTodosState, todosKey, fetchTodos } = await charger<PrefetchModule>("prefetch.ts")
  const { restoreState } = await charger<BrowserModule>("browser.ts")
  const etat = await renderTodosState()
  const client = dansNavigateur(() => restoreState(etat))
  const avant = appels
  assert.deepEqual(client.getQueryData(todosKey), etat.queries[0]?.state.data)
  // staleTime 60 s : le navigateur ne refait pas la requête.
  await client.prefetchQuery({ queryKey: todosKey, queryFn: fetchTodos })
  assert.equal(appels, avant)
})

test("streamed : une requête en attente est déshydratée avant sa fin", async () => {
  let libere: () => void = () => {}
  const attente = new Promise<void>((resolve) => {
    libere = resolve
  })
  fauxFetch()
  reponse = async () => {
    await attente
    return Response.json([{ id: 1, text: "Buy milk", done: false }])
  }
  try {
    const { renderStreamedTodosState } = await charger<StreamedModule>("streamed.ts")
    const etat = renderStreamedTodosState()
    assert.equal(etat.queries.length, 1)
    assert.equal(etat.queries[0]?.state.status, "pending")
  } finally {
    libere()
    reponse = async () => Response.json([{ id: 1, text: "Buy milk", done: false }])
  }
})

test("app : TodosPage rend la liste à partir de l'état préchargé", async () => {
  fauxFetch()
  const { TodosPage } = await charger<AppModule>("app.tsx")
  const element = await TodosPage()
  const html = renderToString(element as Parameters<typeof renderToString>[0])
  assert.match(html, /Buy milk/)
  assert.equal(appels, 1, "la liste vient du préchargement, pas d'une seconde requête")
})
