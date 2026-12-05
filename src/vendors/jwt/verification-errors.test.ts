import { errors } from "jose"
import { errors as noseErrors } from "nosecrypto"
import { expect, it } from "vitest"
import {
    AlgorithmMismatchError,
    InvalidSignatureError,
    JsonWebTokenError,
    JwksEndpointError,
    MalformedTokenError,
} from "../../errors"
import { toVerificationError } from "./verification-errors"

it("maps jose errors to the documented classes and keeps the cause", () => {
    const cases: [Error, new (...args: any[]) => Error][] = [
        [new errors.JOSEAlgNotAllowed("alg"), AlgorithmMismatchError],
        [new errors.JWSInvalid("jws"), MalformedTokenError],
        [new errors.JWTInvalid("jwt"), MalformedTokenError],
        [new errors.JWTClaimValidationFailed("claim", {}), JsonWebTokenError],
        [new errors.JWKSNoMatchingKey(), JsonWebTokenError],
    ]

    for (const [source, expected] of cases) {
        const mapped = toVerificationError(source) as JsonWebTokenError
        expect(mapped).toBeInstanceOf(expected)
        expect(mapped.cause).toBe(source)
    }

    const nose = new noseErrors.JWSSignatureVerificationFailed("signature verification failed")
    const mapped = toVerificationError(nose) as InvalidSignatureError
    expect(mapped).toBeInstanceOf(InvalidSignatureError)
    expect(mapped.cause).toBe(nose)
})

it("returns library and unrelated errors unchanged", () => {
    const endpoint = new JwksEndpointError("down", 503)
    const jwt = new JsonWebTokenError("jwt")
    const other = new TypeError("other")

    expect(toVerificationError(endpoint)).toBe(endpoint)
    expect(toVerificationError(jwt)).toBe(jwt)
    expect(toVerificationError(other)).toBe(other)
    expect(toVerificationError("nope")).toBe("nope")
    expect(toVerificationError(null)).toBe(null)
    expect(toVerificationError({ code: 1 })).toEqual({ code: 1 })
    expect(toVerificationError({ code: "ERR_JWKS_NO_MATCHING_KEY" })).toBeInstanceOf(
        JsonWebTokenError,
    )
    const plainClaim = toVerificationError({ code: "ERR_JWT_CLAIM_VALIDATION_FAILED" })
    expect(plainClaim).toBeInstanceOf(JsonWebTokenError)
    expect((plainClaim as JsonWebTokenError).message).toBe("")
})
