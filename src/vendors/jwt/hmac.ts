import { bytesToBase64Url, isNodeJs, strToUint8Array, utf8ToBase64Url } from "./utils"

export type HmacBackend = "node" | "subtle"

/** Picks node:crypto on Node and Bun, and WebCrypto everywhere else. */
export const chooseHmacBackend = (node: boolean): HmacBackend => (node ? "node" : "subtle")

let backend: HmacBackend = chooseHmacBackend(isNodeJs())

/** Tests use this to exercise the WebCrypto path on Node. */
export const useHmacBackend = (next: HmacBackend) => {
    backend = next
}

let nodeCryptoPromise: Promise<typeof import("node:crypto")> | undefined

const nodeCrypto = () => {
    if (!nodeCryptoPromise) {
        nodeCryptoPromise = import("node:crypto")
    }
    return nodeCryptoPromise
}

const subtleKeys = new Map<string, CryptoKey>()

const subtleKey = async (secret: string, alg: string, usage: "sign" | "verify") => {
    const id = `${usage}\0${alg}\0${secret}`
    const hit = subtleKeys.get(id)
    if (hit) {
        return hit
    }
    const key = await crypto.subtle.importKey(
        "raw",
        strToUint8Array(secret),
        { name: "HMAC", hash: `SHA-${alg.slice(2)}` },
        false,
        [usage],
    )
    subtleKeys.set(id, key)
    return key
}

export const signHmacJwt = async (
    payload: Record<string, unknown>,
    alg: string,
    secret: string,
    protectedHeaders: Record<string, unknown>,
) => {
    const signingInput = `${utf8ToBase64Url(JSON.stringify(protectedHeaders))}.${utf8ToBase64Url(JSON.stringify(payload))}`
    if (backend === "node") {
        const { createHmac } = await nodeCrypto()
        const signature = createHmac(`sha${alg.slice(2)}`, secret)
            .update(signingInput)
            .digest()
        return `${signingInput}.${bytesToBase64Url(signature)}`
    }

    const key = await subtleKey(secret, alg, "sign")
    const signature = new Uint8Array(
        await crypto.subtle.sign("HMAC", key, strToUint8Array(signingInput)),
    )
    return `${signingInput}.${bytesToBase64Url(signature)}`
}

export const verifyHmac = async (
    secret: string,
    alg: string,
    signingInput: string,
    signature: Uint8Array,
) => {
    if (backend === "node") {
        const { createHmac, timingSafeEqual } = await nodeCrypto()
        const expected = createHmac(`sha${alg.slice(2)}`, secret)
            .update(signingInput)
            .digest()
        if (expected.length !== signature.length) {
            return false
        }
        return timingSafeEqual(expected, signature)
    }

    const key = await subtleKey(secret, alg, "verify")
    return crypto.subtle.verify(
        "HMAC",
        key,
        Uint8Array.from(signature),
        strToUint8Array(signingInput),
    )
}
