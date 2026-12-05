import type { JWK } from "jose"
import { importJWK, importPKCS8, importSPKI } from "../jose/runtime"
import { normalizeJwk } from "./utils"

type KeyLike = CryptoKey | Uint8Array | object

export const createLru = <V>(max: number) => {
    const map = new Map<string, V>()
    return {
        get(key: string): V | undefined {
            const value = map.get(key)
            if (value === undefined) {
                return undefined
            }
            map.delete(key)
            map.set(key, value)
            return value
        },
        set(key: string, value: V) {
            if (map.has(key)) {
                map.delete(key)
            }
            map.set(key, value)
            if (map.size > max) {
                map.delete(map.keys().next().value as string)
            }
        },
    }
}

const pemKeys = createLru<KeyLike>(32)
const jwkKeys = new WeakMap<object, Map<string, KeyLike>>()

/** Reuses an imported key for the same JWK object. Callers keep that object. */
export const cachedImportJwk = async (jwk: object, alg: string) => {
    const bucket = jwkKeys.get(jwk) ?? new Map<string, KeyLike>()
    jwkKeys.set(jwk, bucket)
    const hit = bucket.get(alg)
    if (hit) {
        return hit
    }
    const imported = (await importJWK(normalizeJwk(jwk) as JWK, alg)) as KeyLike
    bucket.set(alg, imported)
    return imported
}

export const cachedImportPkcs8 = async (pem: string, alg: string) => {
    const id = `pkcs8\0${alg}\0${pem}`
    const hit = pemKeys.get(id)
    if (hit) {
        return hit
    }
    pemKeys.set(id, (await importPKCS8(pem, alg)) as KeyLike)
    return pemKeys.get(id) as KeyLike
}

export const cachedImportSpki = async (pem: string, alg: string) => {
    const id = `spki\0${alg}\0${pem}`
    const hit = pemKeys.get(id)
    if (hit) {
        return hit
    }
    pemKeys.set(id, (await importSPKI(pem, alg)) as KeyLike)
    return pemKeys.get(id) as KeyLike
}
