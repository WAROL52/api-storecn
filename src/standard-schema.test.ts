import assert from "node:assert/strict"
import { test } from "node:test"
import { z } from "zod"
import { type ApiClient, apiProcedure, createApiClient, createApiContract, safe } from "./index.ts"

test("input, output et errors gardent leurs schémas à l'exécution", () => {
  const input = z.object({ text: z.string() })
  const output = z.object({ id: z.number() })
  const data = z.object({ retryAfter: z.number() })
  const procedure = apiProcedure()
    .input(input)
    .output(output)
    .errors({ RATE_LIMITED: { data }, UNAUTHORIZED: {} })

  assert.equal(procedure["~input"], input)
  assert.equal(procedure["~output"], output)
  assert.deepEqual(procedure["~errors"], ["RATE_LIMITED", "UNAUTHORIZED"])
  assert.equal(procedure["~errorMap"]?.RATE_LIMITED?.data, data)
})

test("sans schéma, rien n'est gardé à l'exécution", () => {
  const procedure = apiProcedure<undefined, number>()

  assert.equal(procedure["~input"], undefined)
  assert.equal(procedure["~output"], undefined)
  assert.equal(procedure["~errorMap"], undefined)
  assert.deepEqual(procedure["~errors"], [])
})

test("l'ordre des méthodes ne fait rien perdre", () => {
  const output = z.object({ id: z.number() })
  const procedure = apiProcedure().errors({ NOT_FOUND: {} }).output(output)

  assert.equal(procedure["~output"], output)
  assert.deepEqual(procedure["~errors"], ["NOT_FOUND"])
})

test("chaque méthode renvoie une nouvelle procédure, l'original ne change pas", () => {
  const base = apiProcedure()
  const withInput = base.input(z.string())

  assert.notEqual(withInput, base)
  assert.equal(base["~input"], undefined)
  assert.notEqual(withInput["~input"], undefined)
})

test("les types du client viennent des schémas", async () => {
  const contract = createApiContract({
    todo: {
      create: apiProcedure()
        .input(z.object({ text: z.string().min(1) }))
        .output(z.object({ id: z.number() }))
        .errors({ RATE_LIMITED: { data: z.object({ retryAfter: z.number() }) } }),
    },
  })
  const client: ApiClient<typeof contract> = createApiClient(contract, () => ({
    todo: { create: async ({ text }) => ({ id: text.length }) },
  }))

  // Vérifié par tsc : ces lignes ne s'exécutent pas.
  function typeChecks(c: ApiClient<typeof contract>) {
    // @ts-expect-error : le texte doit être une chaîne
    void c.todo.create({ text: 1 })
    const created: Promise<{ id: number }> = c.todo.create({ text: "lait" })
    void created
    async function retry() {
      const result = await safe(c.todo.create({ text: "lait" }))
      if (result.isDefined && result.error.code === "RATE_LIMITED") {
        const seconds: number = result.error.data.retryAfter
        // @ts-expect-error : retryAfter est un nombre
        const text: string = result.error.data.retryAfter
        return [seconds, text]
      }
      return null
    }
    void retry
  }
  void typeChecks

  assert.deepEqual(await client.todo.create({ text: "lait" }), { id: 4 })
})
