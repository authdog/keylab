import { AlgorithmMismatchError } from "../../errors/algorithm-mismatch"
import { InvalidSignatureError } from "../../errors/invalid-signature"
import { JwksEndpointError } from "../../errors/jwks-endpoint"
import { JsonWebTokenError } from "../../errors/jwt-error"
import { MalformedTokenError } from "../../errors/malformed-token"
import { JWK_NO_APPLICABLE_KEY, TOKEN_EXPIRED } from "../../errors/messages"
import { TokenExpiredError } from "../../errors/token-expired"

const withCause = <T extends Error>(error: T, cause: unknown): T => {
    Object.defineProperty(error, "cause", {
        value: cause,
        writable: true,
        configurable: true,
        enumerable: false,
    })
    return error
}

const joseCode = (error: unknown) => {
    if (typeof error !== "object" || error === null || !("code" in error)) {
        return ""
    }
    const code = (error as { code: unknown }).code
    return typeof code === "string" ? code : ""
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "")

/**
 * Converts JOSE and decoding failures into the error classes documented in llm-docs/api.md.
 * The original error stays reachable on `cause`. Anything else is returned unchanged.
 * jose and nosecrypto share these `code` values.
 */
export const toVerificationError = (error: unknown): unknown => {
    if (error instanceof JsonWebTokenError || error instanceof JwksEndpointError) {
        return error
    }

    const code = joseCode(error)

    if (code === "ERR_JWT_EXPIRED") {
        const expired = error as { payload: { exp?: unknown } }
        const expiredAt = new Date(Number(expired.payload.exp) * 1000)
        return withCause(new TokenExpiredError(TOKEN_EXPIRED, expiredAt), error)
    }

    if (code === "ERR_JWS_SIGNATURE_VERIFICATION_FAILED") {
        return withCause(new InvalidSignatureError(), error)
    }

    if (code === "ERR_JOSE_ALG_NOT_ALLOWED") {
        return withCause(new AlgorithmMismatchError(), error)
    }

    if (code === "ERR_JWS_INVALID" || code === "ERR_JWT_INVALID") {
        return withCause(new MalformedTokenError(), error)
    }

    if (code === "ERR_JWKS_NO_MATCHING_KEY") {
        return withCause(new JsonWebTokenError(JWK_NO_APPLICABLE_KEY), error)
    }

    if (code === "ERR_JWT_CLAIM_VALIDATION_FAILED") {
        return withCause(new JsonWebTokenError(messageOf(error)), error)
    }

    return error
}
