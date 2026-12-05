import assert from "node:assert/strict"
import { test } from "node:test"
import { createState } from "./state.ts"

test("createState : lecture, set, update, peek", () => {
  const filter = createState("all")
  assert.equal(filter.value, "all")
  filter.set("done")
  assert.equal(filter.peek(), "done")
  filter.update((prev) => `${prev}!`)
  assert.equal(filter.value, "done!")
})

test("subscribe reçoit la valeur courante, puis chaque changement, et se désabonne", () => {
  const count = createState(0)
  const seen: number[] = []
  const stop = count.subscribe((value) => seen.push(value))
  count.set(1)
  count.set(2)
  stop()
  count.set(3)
  // signalcn appelle fn tout de suite, avec la valeur courante.
  assert.deepEqual(seen, [0, 1, 2])
})

test("la valeur n'est pas écrivable directement", () => {
  const count = createState(0)
  assert.throws(() => {
    // @ts-expect-error : value est en lecture seule, l'écriture passe par set
    count.value = 5
  })
})
