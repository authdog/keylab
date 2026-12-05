import type { CompactJWEHeaderParameters, CryptoKey, JWK } from "jose"
import { CompactEncrypt, compactDecrypt, importJWK, importPKCS8, importSPKI } from "jose"
import { AlgorithmMismatchError } from "../../errors/algorithm-mismatch"
import { JsonWebTokenError } from "../../errors/jwt-error"
import { MalformedTokenError } from "../../errors/malformed-token"
import { JWT_NON_SUPPORTED_ALGORITHM } from "../../errors/messages"
import { base64UrlToBytes, base64UrlToUtf8 } from "../jwt/utils"

export interface IEncryptJweOptions {
    /** JWE key management algorithm (e.g. "RSA-OAEP", "ECDH-ES", "A256KW", "dir") */
    alg: string
    /** Content encryption algorithm (e.g. "A256GCM", "A128CBC-HS256"). Stays a string so other accepted labels still pass through. */
    enc: string
    /** The public key or symmetric key to encrypt with (PEM string, JWK object, or raw secret) */
    key: string | JWK | Uint8Array
    /** Optional Key ID to include in the JWE header */
    kid?: string
}

export interface IDecryptJweOptions {
    /** The private key or symmetric key to decrypt with (PEM string, JWK object, or raw secret) */
    key: string | JWK | Uint8Array
    /** Expected algorithms — if provided, the JWE alg/enc must match */
    expectedAlg?: string
    expectedEnc?: string
}

export interface IDecryptedJwe {
    plaintext: string
    protectedHeader: CompactJWEHeaderParameters
}

const resolveKey = async (
    key: string | JWK | Uint8Array,
    alg: string,
    isPrivate: boolean,
): Promise<CryptoKey | Uint8Array> => {
    if (key instanceof Uint8Array) {
        return key
    }

    if (typeof key === "object" && key !== null && "kty" in key) {
        return await importJWK(key as JWK, alg)
    }

    if (typeof key === "string") {
        if (isPrivate) {
            return await importPKCS8(key, alg)
        }
        return await importSPKI(key, alg)
    }

    throw new Error("Unsupported key format for JWE")
}

const readJweHeader = (compact: string): CompactJWEHeaderParameters => {
    const encoded = compact.split(".")[0]
    if (!encoded) {
        throw new MalformedTokenError()
    }
    try {
        const header = JSON.parse(base64UrlToUtf8(encoded))
        if (!header || typeof header !== "object") {
            throw new MalformedTokenError()
        }
        return header
    } catch (error) {
        if (error instanceof MalformedTokenError) {
            throw error
        }
        throw new MalformedTokenError()
    }
}

/**
 * Encrypt plaintext into a JWE compact serialization string.
 */
export const encryptJwe = async (
    plaintext: string,
    options: IEncryptJweOptions,
): Promise<string> => {
    const { alg, enc, key, kid } = options
    if (alg === "RSA1_5") {
        throw new JsonWebTokenError(JWT_NON_SUPPORTED_ALGORITHM)
    }
    const resolvedKey = await resolveKey(key, alg, false)

    const header: CompactJWEHeaderParameters = { alg, enc }
    if (kid) {
        header.kid = kid
    }

    const jwe = await new CompactEncrypt(new TextEncoder().encode(plaintext))
        .setProtectedHeader(header)
        .encrypt(resolvedKey)

    return jwe
}

/**
 * Decrypt a JWE compact serialization string back to plaintext.
 */
const readJweHeaderOrUndefined = (compact: string): CompactJWEHeaderParameters | undefined => {
    try {
        return readJweHeader(compact)
    } catch {
        return undefined
    }
}

const rsaPrivateKey = async (key: string | JWK | Uint8Array) => {
    const { createPrivateKey } = await import("node:crypto")
    if (typeof key === "string") {
        return createPrivateKey(key)
    }
    if (key instanceof Uint8Array) {
        throw new Error("Unsupported key format for JWE")
    }
    return createPrivateKey({ key, format: "jwk" })
}

/**
 * `jose` 6 no longer implements RSA1_5. Decrypt AES-GCM ciphertext with the
 * runtime RSA PKCS#1 v1.5 unwrap. New encryption stays refused.
 */
const decryptRsa1_5 = async (
    compact: string,
    key: string | JWK | Uint8Array,
    header: CompactJWEHeaderParameters,
): Promise<IDecryptedJwe> => {
    const enc = header.enc ?? ""
    if (!/^A(128|192|256)GCM$/.test(enc)) {
        throw new JsonWebTokenError(JWT_NON_SUPPORTED_ALGORITHM)
    }

    const parts = compact.split(".")
    if (parts.length !== 5 || parts.some((part) => part.length === 0)) {
        throw new JsonWebTokenError("decryption failed")
    }

    const keyObject = await rsaPrivateKey(key)
    try {
        const { privateDecrypt, constants } = await import("node:crypto")
        const cek = privateDecrypt(
            { key: keyObject, padding: constants.RSA_PKCS1_PADDING },
            base64UrlToBytes(parts[1]),
        )
        const iv = base64UrlToBytes(parts[2])
        const ciphertext = base64UrlToBytes(parts[3])
        const tag = base64UrlToBytes(parts[4])
        const combined = new Uint8Array(ciphertext.length + tag.length)
        combined.set(ciphertext, 0)
        combined.set(tag, ciphertext.length)
        const aes = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, [
            "decrypt",
        ])
        const plain = await crypto.subtle.decrypt(
            {
                name: "AES-GCM",
                iv,
                additionalData: new TextEncoder().encode(parts[0]),
                tagLength: 128,
            },
            aes,
            combined,
        )
        return {
            plaintext: new TextDecoder().decode(plain),
            protectedHeader: header,
        }
    } catch {
        throw new JsonWebTokenError("decryption failed")
    }
}

export const decryptJwe = async (
    compact: string,
    options: IDecryptJweOptions,
): Promise<IDecryptedJwe> => {
    const { key, expectedAlg, expectedEnc } = options
    const header =
        expectedAlg || expectedEnc ? readJweHeader(compact) : readJweHeaderOrUndefined(compact)
    if (
        header &&
        ((expectedAlg && header.alg !== expectedAlg) || (expectedEnc && header.enc !== expectedEnc))
    ) {
        throw new AlgorithmMismatchError()
    }
    if (header?.alg === "RSA1_5") {
        return decryptRsa1_5(compact, key, header)
    }
    const algForImport = expectedAlg || "RSA-OAEP"
    const resolvedKey = await resolveKey(key, algForImport, true)

    const { plaintext, protectedHeader } = await compactDecrypt(compact, resolvedKey)

    return {
        plaintext: new TextDecoder().decode(plaintext),
        protectedHeader: protectedHeader as CompactJWEHeaderParameters,
    }
}
