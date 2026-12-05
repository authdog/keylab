import type { JWTPayload } from "jose"
import { InvalidSignatureError } from "../../errors/invalid-signature"
import { assertClaims } from "./claims"
import { verifyHmac } from "./hmac"
import { parseJwtParts } from "./utils"

/**
 * jose and nosecrypto reject an empty `crit` array before they check the
 * signature. An empty list is not a critical extension, so these paths check
 * the signature over the original signing input and leave claim checks to the caller.
 */

const EC_CURVE: Record<string, string> = {
    ES256: "P-256",
    ES384: "P-384",
    ES512: "P-521",
}

type ImportAlgorithm = Parameters<SubtleCrypto["importKey"]>[2]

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

const isCryptoKey = (key: object): key is CryptoKey => key instanceof CryptoKey

const algorithmFor = (alg: string): ImportAlgorithm | null => {
    if (alg === "EdDSA" || alg === "Ed25519") {
        return { name: "Ed25519" }
    }
    if (alg.startsWith("PS")) {
        return { name: "RSA-PSS", hash: `SHA-${alg.slice(-3)}` }
    }
    if (alg.startsWith("RS")) {
        return { name: "RSASSA-PKCS1-v1_5", hash: `SHA-${alg.slice(-3)}` }
    }
    const namedCurve = EC_CURVE[alg]
    if (!namedCurve) {
        return null
    }
    return { name: "ECDSA", namedCurve }
}

const verifyWithKeyObject = async (
    alg: string,
    key: object,
    signature: BufferSource,
    data: BufferSource,
) => {
    const { KeyObject } = await import("node:crypto")
    if (!(key instanceof KeyObject)) {
        return false
    }
    const algorithm = algorithmFor(alg)
    if (!algorithm) {
        return false
    }
    const cryptoKey = await crypto.subtle.importKey(
        "jwk",
        key.export({ format: "jwk" }) as JsonWebKey,
        algorithm,
        false,
        ["verify"],
    )
    return crypto.subtle.verify(verifyParams(alg, cryptoKey), cryptoKey, signature, data)
}

export const verifyEmptyCritCompact = async (token: string, keys: readonly object[]) => {
    const parts = parseJwtParts(token)
    const data = new TextEncoder().encode(parts.signingInput)
    const alg = String(parts.protectedHeader.alg)

    for (const key of keys) {
        const ok = isCryptoKey(key)
            ? await crypto.subtle.verify(verifyParams(alg, key), key, parts.signature, data)
            : await verifyWithKeyObject(alg, key, parts.signature, data)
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
    const ok = await verifyHmac(
        secret,
        String(parts.protectedHeader.alg),
        parts.signingInput,
        parts.signature,
    )
    if (!ok || !parts.payload.exp) {
        return null
    }

    assertClaims(parts.payload, { clockTolerance })
    return parts.payload
}
