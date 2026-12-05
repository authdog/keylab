import type { JWTPayload } from "jose"
import { InvalidSignatureError } from "../../errors/invalid-signature"
import { assertClaims } from "./claims"
import { parseJwtParts } from "./utils"

/**
 * `jose` rejects an empty `crit` array before it checks the signature.
 * An empty list is not a critical extension, so these paths check the
 * signature over the original signing input and leave claim checks to the caller.
 */

const verifyParams = (
    alg: string,
    key: CryptoKey,
): AlgorithmIdentifier | RsaPssParams | EcdsaParams => {
    if (key.algorithm.name === "Ed25519") {
        return { name: "Ed25519" }
    }

    const hash = `SHA-${alg.slice(-3)}`
    if (key.algorithm.name === "RSA-PSS") {
        return {
            name: "RSA-PSS",
            hash,
            saltLength: Number(alg.slice(-3)) >> 3,
        }
    }

    return { name: key.algorithm.name, hash }
}

export const verifyEmptyCritCompact = async (token: string, keys: CryptoKey[]) => {
    const parts = parseJwtParts(token)
    const data = new TextEncoder().encode(parts.signingInput)

    for (const key of keys) {
        const ok = await crypto.subtle.verify(
            verifyParams(parts.protectedHeader.alg, key),
            key,
            parts.signature,
            data,
        )
        if (ok) {
            return {
                payload: parts.payload as JWTPayload,
                protectedHeader: parts.protectedHeader,
            }
        }
    }

    throw new InvalidSignatureError()
}

export const verifyHsEmptyCrit = async (token: string, secret: string, clockTolerance: number) => {
    const parts = parseJwtParts(token)
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: `SHA-${parts.protectedHeader.alg.slice(-3)}` },
        false,
        ["verify"],
    )
    const ok = await crypto.subtle.verify(
        "HMAC",
        key,
        parts.signature,
        new TextEncoder().encode(parts.signingInput),
    )
    if (!ok || !parts.payload.exp) {
        return null
    }

    assertClaims(parts.payload, { clockTolerance })
    return parts.payload
}
