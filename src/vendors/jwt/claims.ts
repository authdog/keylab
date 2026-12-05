import { msg } from "../../errors"
import { InsufficientScopeError } from "../../errors/insufficient-scope"
import { JsonWebTokenError } from "../../errors/jwt-error"
import { MalformedTokenError } from "../../errors/malformed-token"
import { TOKEN_EXPIRED } from "../../errors/messages"
import { TokenExpiredError } from "../../errors/token-expired"

export interface IRequiredClaims {
    requiredIssuer?: string
    requiredAudiences?: string[]
    requiredScopes?: string[]
    /** Whole seconds of skew allowed for `exp` and `nbf`. Default 0. */
    clockTolerance?: number
}

/**
 * Whole seconds, zero or greater. `-0` counts as zero.
 * Throws before any timestamp comparison when the value is unusable.
 */
export const normalizeClockTolerance = (value: number | undefined): number => {
    if (value === undefined) {
        return 0
    }
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
        throw new JsonWebTokenError("clockTolerance must be a whole number of seconds")
    }
    return value
}

/** An empty `crit` list is not a rejection. A non-empty list is. */
export const isEmptyCrit = (header: { crit?: unknown }) =>
    Array.isArray(header.crit) && header.crit.length === 0

/**
 * Rejects a critical-extension list the library does not implement.
 * An absent parameter and an empty list are accepted. The library implements none.
 */
export const assertCriticalHeader = (header: Record<string, unknown>) => {
    if (!("crit" in header)) {
        return
    }

    const crit = header.crit
    if (!Array.isArray(crit) || crit.some((item) => typeof item !== "string")) {
        throw new MalformedTokenError()
    }
    if (crit.length > 0) {
        throw new JsonWebTokenError("critical extension is not supported")
    }
}

/**
 * Reads granted scopes from `scp` (array, or a space- or comma-separated string),
 * falling back to the OAuth `scope` claim. Throws when `scp` has another type.
 */
export const extractScopes = (payload: Record<string, unknown>): string[] => {
    const scp = payload.scp ?? payload.scope
    if (scp === undefined || scp === null) {
        return []
    }
    if (Array.isArray(scp)) {
        return scp.filter((scope): scope is string => typeof scope === "string")
    }
    if (typeof scp === "string") {
        return scp.split(/[\s,]+/).filter(Boolean)
    }
    throw new Error(msg.INVALID_SCOPE_FIELD_TYPE)
}

export const hasRequiredScopes = (payload: Record<string, unknown>, requiredScopes: string[]) => {
    const granted = extractScopes(payload)
    return requiredScopes.every((scope) => granted.includes(scope))
}

export const assertRequiredScopes = (
    payload: Record<string, unknown>,
    requiredScopes: string[] | undefined,
) => {
    if (!requiredScopes?.length) {
        return
    }

    let satisfied = false
    try {
        satisfied = hasRequiredScopes(payload, requiredScopes)
    } catch {
        satisfied = false
    }

    if (!satisfied) {
        throw new InsufficientScopeError(requiredScopes)
    }
}

const assertTimestamp = (payload: Record<string, unknown>, claim: "exp" | "nbf") => {
    const value = payload[claim]
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) {
        throw new JsonWebTokenError(`"${claim}" claim must be a number`)
    }
    return value as number | undefined
}

/**
 * Enforces time, issuer, audience, and scope requirements on an already verified payload,
 * so every verification path applies them the same way. The portable verifiers check only
 * the signature, so this is where their tokens expire.
 */
export const assertClaims = (payload: Record<string, unknown>, claims: IRequiredClaims = {}) => {
    const { requiredIssuer, requiredAudiences, requiredScopes } = claims
    const tolerance = normalizeClockTolerance(claims.clockTolerance)
    const now = Math.floor(Date.now() / 1000)

    const exp = assertTimestamp(payload, "exp")
    if (exp !== undefined && exp <= now - tolerance) {
        throw new TokenExpiredError(TOKEN_EXPIRED, new Date(exp * 1000))
    }

    const nbf = assertTimestamp(payload, "nbf")
    if (nbf !== undefined && nbf > now + tolerance) {
        throw new JsonWebTokenError('"nbf" claim timestamp check failed')
    }

    if (requiredIssuer && payload.iss !== requiredIssuer) {
        throw new JsonWebTokenError('unexpected "iss" claim value')
    }

    if (requiredAudiences?.length) {
        const aud = payload.aud
        const audiences = Array.isArray(aud) ? aud : typeof aud === "string" ? [aud] : []
        if (!requiredAudiences.some((required) => audiences.includes(required))) {
            throw new JsonWebTokenError('unexpected "aud" claim value')
        }
    }

    assertRequiredScopes(payload, requiredScopes)
}
