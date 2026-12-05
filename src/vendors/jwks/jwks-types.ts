import type { JwksCache } from "./jwks-cache"

export interface IJwksClient {
    jwksUri?: string // required for RS256
    /** @deprecated Has no effect. Pass `jwksUri` for a remote set or `adhoc` for an in-memory key. */
    domainUri?: string
    /** @deprecated Has no effect: `fetch` cannot disable TLS verification portably. */
    verifySsl?: boolean
}

// https://datatracker.ietf.org/doc/html/rfc7517
export interface IJwkRecordVisible {
    kty: string // key type
    kid: string // key id
    use: string // public key use
    alg: string // algorithm
    e: string // exponent
    n: string // modulus
}

export interface IVerifyRSATokenCredentials {
    jwksUri?: string
    /** @deprecated Has no effect: `fetch` cannot disable TLS verification portably. */
    verifySsl?: boolean
    requiredAudiences?: string[]
    requiredIssuer?: string
    requiredScopes?: string[]
    /** Whole seconds of clock skew allowed for `exp` and `nbf`. Default 0. */
    clockTolerance?: number
    adhoc?: [IJwkRecordVisible]
    /** Cache used for `jwksUri` lookups (default: the shared default cache) */
    jwksCache?: JwksCache
}
