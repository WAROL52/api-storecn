import assert from "node:assert/strict"
import { test } from "node:test"
import { oc } from "@orpc/contract"
import { z } from "zod"
import { convertOrpcContractToApiContract } from "./orpc.ts"

type ProcedureErrors = { "~errors": string[] }
type Converted = Record<string, Record<string, ProcedureErrors>>

// Cas limites du convertisseur de contrat. Les comportements "cible post-fix"
// (singleton isolé / errorMap manquant ou non-record) sont épinglés tels que
// demandés : ils peuvent être rouges tant que le correctif Alice n'est pas
// intégré sur cette branche.

test("contrat vide -> contrat vide", () => {
  assert.deepEqual(convertOrpcContractToApiContract({}), {})
})

test("groupe vide -> groupe vide conservé", () => {
  assert.deepEqual(convertOrpcContractToApiContract({ todo: {} }), { todo: {} })
})

test("groupe non-record null -> erreur explicite routeur", () => {
  assert.throws(
    () => convertOrpcContractToApiContract({ todo: null } as never),
    /is not an oRPC router/,
  )
})

test("groupe non-record string -> erreur explicite routeur", () => {
  assert.throws(
    () => convertOrpcContractToApiContract({ todo: "x" } as never),
    /is not an oRPC router/,
  )
})

test("groupe non-record tableau -> erreur explicite routeur (cible)", () => {
  assert.throws(
    () => convertOrpcContractToApiContract({ todo: [] } as never),
    /is not an oRPC router/,
  )
})

test("groupe non-record fonction -> erreur explicite routeur", () => {
  assert.throws(
    () => convertOrpcContractToApiContract({ todo: (() => undefined) as never } as never),
    /is not an oRPC router/,
  )
})

test("procédure sans ~orpc -> erreur explicite procédure", () => {
  assert.throws(
    () => convertOrpcContractToApiContract({ todo: { getAll: {} } } as never),
    /is not an oRPC procedure/,
  )
})

test("~orpc present mais errorMap manquant -> codes [] sans throw (cible post-fix Alice)", () => {
  const result = convertOrpcContractToApiContract({
    todo: { getAll: { "~orpc": {} } },
  } as never) as unknown as { todo: { getAll: ProcedureErrors } }
  assert.deepEqual(result.todo.getAll["~errors"], [])
})

test("~orpc present mais errorMap null (non-record) -> codes [] sans throw (cible post-fix Alice)", () => {
  const result = convertOrpcContractToApiContract({
    todo: { getAll: { "~orpc": { errorMap: null } } },
  } as never) as unknown as { todo: { getAll: ProcedureErrors } }
  assert.deepEqual(result.todo.getAll["~errors"], [])
})

test("~orpc present mais errorMap string (non-record) -> codes [] sans throw (cible post-fix Alice)", () => {
  const result = convertOrpcContractToApiContract({
    todo: { getAll: { "~orpc": { errorMap: "x" } } },
  } as never) as unknown as { todo: { getAll: ProcedureErrors } }
  assert.deepEqual(result.todo.getAll["~errors"], [])
})

test("groupe singleton isole (procedure seule) -> exclu du resultat sans throw (cible post-fix Alice)", () => {
  const ping = oc.output(z.string())
  const result = convertOrpcContractToApiContract({ ping } as never)
  assert.deepEqual(result, {})
})

test("contrat mixte reel via oc (2 groupes + 1 singleton) -> seules les cles des groupes restent (cible post-fix Alice)", () => {
  const singleton = oc.output(z.string())
  const contract = {
    todo: {
      getAll: oc.output(z.array(z.string())),
      create: oc.input(z.string()).output(z.string()),
    },
    health: {
      ping: oc.output(z.string()),
    },
    lone: singleton,
  }
  const result = convertOrpcContractToApiContract(contract as never) as unknown as {
    todo: Record<string, ProcedureErrors>
    health: Record<string, ProcedureErrors>
  }
  assert.deepEqual(Object.keys(result).sort(), ["health", "todo"])
  assert.deepEqual(Object.keys(result.todo).sort(), ["create", "getAll"])
  assert.deepEqual(Object.keys(result.health).sort(), ["ping"])
})

test("les cles de codes sont preservees quand errorMap a des schemas (codes seuls au runtime)", () => {
  const contract = {
    todo: {
      getOne: oc
        .input(z.object({ id: z.number() }))
        .output(z.object({ id: z.number() }))
        .errors({
          NOT_FOUND: { data: z.object({ id: z.number() }) },
          FORBIDDEN: { data: z.object({ reason: z.string() }) },
        }),
      ping: oc.output(z.string()),
    },
  }
  const result = convertOrpcContractToApiContract(contract)
  assert.deepEqual(result.todo.getOne["~errors"], ["NOT_FOUND", "FORBIDDEN"])
  assert.deepEqual(result.todo.ping["~errors"], [])
})

// Au-dela des cas cibles listés : meta ~orpc invalide (null / non-record).
// Comportement actuel après fix : erreur explicite (plus un TypeError nu).
test("~orpc null -> erreur explicite metadata invalide", () => {
  assert.throws(
    () => convertOrpcContractToApiContract({ todo: { getAll: { "~orpc": null } } } as never),
    /oRPC procedure metadata is missing or invalid/,
  )
})

test("~orpc string (non-record) -> erreur explicite metadata invalide", () => {
  assert.throws(
    () => convertOrpcContractToApiContract({ todo: { getAll: { "~orpc": "x" } } } as never),
    /oRPC procedure metadata is missing or invalid/,
  )
})
