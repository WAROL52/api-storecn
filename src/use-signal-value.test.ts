import assert from "node:assert/strict"
import { test } from "node:test"
import { JSDOM } from "jsdom"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { useSignalValue } from "./react.ts"
import { createState, type State } from "./state.ts"

// React n'envoie act() aux mises à jour que si cet indicateur est posé.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

// DOM minimal pour react-dom/client, exposé en globales comme dans un navigateur.
const dom = new JSDOM("<!doctype html><html><body></body></html>")
for (const [key, value] of Object.entries({
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement,
})) {
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
}

function mount(ui: ReturnType<typeof createElement>) {
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  act(() => root.render(ui))
  return { container, root }
}

test("useSignalValue : le rendu suit chaque changement de l'état", () => {
  const count = createState(0)
  function Counter() {
    return createElement("span", null, String(useSignalValue(count)))
  }
  const { container, root } = mount(createElement(Counter))
  assert.equal(container.textContent, "0")
  act(() => count.set(1))
  assert.equal(container.textContent, "1")
  act(() => count.update((n) => n + 1))
  assert.equal(container.textContent, "2")
  act(() => root.unmount())
  container.remove()
})

test("useSignalValue : se désabonne au démontage", () => {
  const base = createState("a")
  let active = 0
  const tracked: State<string> = {
    ...base,
    subscribe(fn) {
      active++
      const stop = base.subscribe(fn)
      return () => {
        active--
        stop()
      }
    },
  }
  function Label() {
    return createElement("span", null, useSignalValue(tracked))
  }
  const { container, root } = mount(createElement(Label))
  assert.equal(active, 1)
  act(() => root.unmount())
  assert.equal(active, 0)
  container.remove()
})
