import assert from "node:assert/strict"
import { test } from "node:test"
import { markDeclared, toDefinedError } from "./errors.ts"
import {
  type ApiCall,
  ApiError,
  type ApiErrorOf,
  apiErrorData,
  isDefinedError,
  safe,
} from "./index.ts"

const declared = {
  RATE_LIMITED: { data: apiErrorData<{ retryAfter: number }>() },
  UNAUTHORIZED: {},
} as const

type Declared = typeof declared

test("ApiError : message par défaut = code, non déclarée par défaut", () => {
  const error = new ApiError("NOT_FOUND")
  assert.equal(error.message, "NOT_FOUND")
  assert.equal(error.code, "NOT_FOUND")
  assert.equal(error.name, "ApiError")
  assert.equal(error.defined, false)
  assert.equal(error.data, undefined)
  assert.ok(error instanceof Error)
})

test("ApiError : message, données et cause sont gardés ; defined n'est pas forgeable", () => {
  const cause = new Error("réseau")
  const error = new ApiError("RATE_LIMITED", {
    message: "trop de requêtes",
    data: { retryAfter: 60 },
    cause,
  })
  assert.equal(error.message, "trop de requêtes")
  assert.deepEqual(error.data, { retryAfter: 60 })
  assert.equal(error.cause, cause)
  assert.equal(error.defined, false)
})

test("apiErrorData renvoie une valeur vide", () => {
  assert.deepEqual(apiErrorData<{ retryAfter: number }>(), {})
})

test("isDefinedError : vrai seulement pour une ApiError déclarée", () => {
  assert.equal(isDefinedError(new Error("x")), false)
  assert.equal(isDefinedError(new ApiError("X")), false)
  const marked = toDefinedError(new ApiError("X"), ["X"])
  assert.ok(marked instanceof ApiError)
  assert.equal(isDefinedError(marked), true)
})

test("isDefinedError : affine le type vers les erreurs déclarées", () => {
  const error: ApiErrorOf<Declared> = toDefinedError(
    new ApiError("RATE_LIMITED", { data: { retryAfter: 5 } }),
    ["RATE_LIMITED"],
  ) as ApiErrorOf<Declared>
  if (isDefinedError(error) && error.code === "RATE_LIMITED") {
    const seconds: number = error.data.retryAfter
    assert.equal(seconds, 5)
  }
})

test("toDefinedError : marque seulement un code déclaré et non encore marqué", () => {
  const plain = new Error("x")
  assert.equal(toDefinedError(plain, ["X"]), plain)

  const undeclared = new ApiError("Y")
  assert.equal(toDefinedError(undeclared, ["X"]), undeclared)

  const already = toDefinedError(new ApiError("X"), ["X"])
  assert.equal(toDefinedError(already, ["X"]), already)

  const marked = toDefinedError(new ApiError("X", { message: "m", data: 1, cause: "c" }), ["X"])
  assert.ok(marked instanceof ApiError)
  assert.equal(marked.defined, true)
  assert.equal(marked.message, "m")
  assert.equal(marked.data, 1)
  assert.equal(marked.cause, "c")
})

test("markDeclared : la valeur passe, une erreur déclarée sort marquée, une inconnue telle quelle", async () => {
  const ok = markDeclared(async (n: number) => n + 1, ["X"])
  assert.equal(await ok(1), 2)

  const declaredFailure = markDeclared(async () => {
    throw new ApiError("X")
  }, ["X"])
  await assert.rejects(declaredFailure(undefined), (error) => isDefinedError(error))

  const unknownFailure = markDeclared(async () => {
    throw new Error("boom")
  }, ["X"])
  await assert.rejects(unknownFailure(undefined), /boom/)
})

test("safe : valeur, erreur déclarée et erreur inconnue, en tuple et en objet", async () => {
  const success = await safe(Promise.resolve(42) as ApiCall<number, Declared>)
  assert.deepEqual([success[0], success[1], success[2]], [null, 42, false])
  assert.deepEqual([success.error, success.data, success.isDefined], [null, 42, false])

  const rate = toDefinedError(new ApiError("RATE_LIMITED", { data: { retryAfter: 60 } }), [
    "RATE_LIMITED",
  ]) as ApiError<"RATE_LIMITED", { retryAfter: number }>
  const declaredResult = await safe(Promise.reject(rate) as ApiCall<number, Declared>)
  assert.equal(declaredResult.isDefined, true)
  assert.equal(declaredResult.error, rate)
  assert.equal(declaredResult.data, undefined)

  const boom = new Error("boom")
  const unknownResult = await safe(Promise.reject(boom) as ApiCall<number, Declared>)
  assert.equal(unknownResult.isDefined, false)
  assert.equal(unknownResult.error, boom)
})

test("safe : le type de l'erreur suit les codes déclarés", async () => {
  const result = await safe(
    Promise.reject(
      toDefinedError(new ApiError("RATE_LIMITED", { data: { retryAfter: 1 } }), ["RATE_LIMITED"]),
    ) as ApiCall<number, Declared>,
  )
  if (result.isDefined && result.error.code === "RATE_LIMITED") {
    const seconds: number = result.error.data.retryAfter
    assert.equal(seconds, 1)
    // @ts-expect-error : retryAfter est un nombre, pas une chaîne
    const wrong: string = result.error.data.retryAfter
    assert.equal(typeof wrong, "number")
  }
})
