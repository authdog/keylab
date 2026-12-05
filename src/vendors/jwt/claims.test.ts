import { expect, it } from "vitest"
import { InsufficientScopeError, JsonWebTokenError, MalformedTokenError } from "../../errors"
import {
    assertClaims,
    assertCriticalHeader,
    assertRequiredScopes,
    extractScopes,
    hasRequiredScopes,
    isEmptyCrit,
    normalizeClockTolerance,
} from "./claims"

it("extracts scopes from arrays, separated strings, and the OAuth scope claim", () => {
    expect(extractScopes({ scp: ["a", 1, "b"] })).toEqual(["a", "b"])
    expect(extractScopes({ scp: "a, b c" })).toEqual(["a", "b", "c"])
    expect(extractScopes({ scope: "openid email" })).toEqual(["openid", "email"])
    expect(extractScopes({ scp: null })).toEqual([])
    expect(extractScopes({})).toEqual([])
})

it("throws for scope claims of another type", () => {
    expect(() => extractScopes({ scp: { admin: true } })).toThrow("Invalid scp field type")
    expect(() => hasRequiredScopes({ scp: 1 }, ["admin"])).toThrow()
})

it("treats an unreadable scope claim as insufficient", () => {
    expect(() => assertRequiredScopes({ scp: { admin: true } }, ["admin"])).toThrow(
        InsufficientScopeError,
    )
    expect(() => assertRequiredScopes({}, ["admin"])).toThrow(InsufficientScopeError)
    expect(() => assertRequiredScopes({}, [])).not.toThrow()
    expect(() => assertRequiredScopes({}, undefined)).not.toThrow()
})

it("accepts only a whole number of seconds of clock tolerance", () => {
    expect(normalizeClockTolerance(undefined)).toBe(0)
    expect(normalizeClockTolerance(0)).toBe(0)
    expect(normalizeClockTolerance(-0) + 1).toBe(1)
    expect(normalizeClockTolerance(5)).toBe(5)
    expect(() => normalizeClockTolerance(-1)).toThrow(JsonWebTokenError)
    expect(() => normalizeClockTolerance(1.5)).toThrow(JsonWebTokenError)
})

it("rejects unknown critical extensions and accepts an empty list", () => {
    expect(isEmptyCrit({})).toBe(false)
    expect(isEmptyCrit({ crit: "bork" })).toBe(false)
    expect(isEmptyCrit({ crit: ["bork"] })).toBe(false)
    expect(isEmptyCrit({ crit: [] })).toBe(true)
    expect(() => assertCriticalHeader({ alg: "HS256" })).not.toThrow()
    expect(() => assertCriticalHeader({ alg: "HS256", crit: [] })).not.toThrow()
    expect(() => assertCriticalHeader({ alg: "HS256", crit: ["bork"] })).toThrow(JsonWebTokenError)
    expect(() => assertCriticalHeader({ alg: "HS256", crit: "bork" })).toThrow(MalformedTokenError)
    expect(() => assertCriticalHeader({ alg: "HS256", crit: [1] })).toThrow(MalformedTokenError)
})

it("accepts a string audience and rejects a missing one", () => {
    expect(() => assertClaims({ aud: "api" }, { requiredAudiences: ["api"] })).not.toThrow()
    expect(() => assertClaims({}, { requiredAudiences: ["api"] })).toThrow(
        'unexpected "aud" claim value',
    )
})
