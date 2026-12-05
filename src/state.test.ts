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

test("plusieurs abonnés : chacun reçoit chaque changement, un désabonnement ne touche que le sien", () => {
  const count = createState(0)
  const seen: string[] = []
  const stopA = count.subscribe((v) => seen.push(`a${v}`))
  const stopB = count.subscribe((v) => seen.push(`b${v}`))
  const stopC = count.subscribe((v) => seen.push(`c${v}`))
  seen.length = 0
  count.set(1)
  assert.deepEqual(seen.sort(), ["a1", "b1", "c1"])
  stopB()
  seen.length = 0
  count.set(2)
  assert.deepEqual(seen.sort(), ["a2", "c2"])
  stopC()
  seen.length = 0
  count.set(3)
  assert.deepEqual(seen.sort(), ["a3"])
  stopA()
  seen.length = 0
  count.set(4)
  assert.deepEqual(seen, [])
})

test("un abonné qui lève à l'abonnement : subscribe lève, et le signal reste utilisable", () => {
  const count = createState(0)
  assert.throws(
    () =>
      count.subscribe(() => {
        throw new Error("abonnement")
      }),
    /abonnement/,
  )
  count.set(1)
  assert.equal(count.value, 1)
})

test("un abonné qui lève pendant set : set lève, les autres abonnés tournent quand même", () => {
  const count = createState(0)
  const seen: number[] = []
  count.subscribe((v) => {
    if (v === 1) throw new Error("boom")
  })
  count.subscribe((v) => seen.push(v))
  assert.throws(() => count.set(1), /boom/)
  assert.deepEqual(seen, [0, 1])
  count.set(2)
  assert.deepEqual(seen, [0, 1, 2])
})

test("deux abonnés qui lèvent : set remonte la première erreur de l'ordre de drainage", () => {
  const count = createState(0)
  count.subscribe((v) => {
    if (v === 1) throw new Error("premier")
  })
  count.subscribe((v) => {
    if (v === 1) throw new Error("second")
  })
  assert.throws(() => count.set(1), /premier/)
})

test("un abonné qui réécrit l'état à chaque appel lève « Cycle detected »", () => {
  const count = createState(0)
  assert.throws(() => count.subscribe((v) => count.set(v + 1)), /Cycle detected/)
})

test("un abonné qui se désabonne pendant son appel ne reçoit plus rien", () => {
  const count = createState(0)
  const seen: number[] = []
  let stop: () => void = () => {}
  stop = count.subscribe((v) => {
    seen.push(v)
    if (v === 1) stop()
  })
  count.set(1)
  count.set(2)
  assert.deepEqual(seen, [0, 1])
})

test("deux écritures dans un même drainage ne relancent un abonné qu'une fois", () => {
  const count = createState(0)
  const seen: number[] = []
  count.subscribe((v) => {
    if (v === 1) count.set(2)
  })
  count.subscribe((v) => seen.push(v))
  count.set(1)
  assert.deepEqual(seen, [0, 2])
})
