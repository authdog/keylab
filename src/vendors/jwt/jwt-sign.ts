import type { KeyObject } from "node:crypto"
import {
    type CryptoKey,
    exportJWK,
    exportPKCS8,
    exportSPKI,
    generateKeyPair as generateJoseKeyPair,
    type JWTHeaderParameters,
    type JWTPayload,
    SignJWT,
} from "jose"
import { KID_BYTE_LENGTH } from "../../constants"
import { JwtAlgorithmsEnum as Algs, JwtKeyTypes } from "../../enums"
import { JsonWebTokenError } from "../../errors/jwt-error"
import { signHmacJwt } from "./hmac"
import type { IGetKeyPair, IKeyPair } from "./interfaces"
import { cachedImportJwk, cachedImportPkcs8 } from "./key-cache"
import {
    createPortableKeyPair,
    isPortableAlgorithm,
    needsPortableEdDsa,
    signPortableJwt,
} from "./portable-algorithms"
import { createMlDsaKeyPair, isMlDsaAlgorithm, signMlDsaJwt } from "./portable-ml-dsa"
import { bytesToBase64Url, bytesToHex, getRandomBytes, strToUint8Array } from "./utils"

interface ISignJwtOpts {
    kid?: string
}

const normalizedJwtAlg = (alg: Algs) =>
    alg === Algs.Ed25519 || alg === Algs.Ed448 ? Algs.EdDSA : alg

const getJwkUse = (algorithmIdentifier: Algs) => {
    if (
        [
            Algs.RSA_OAEP,
            Algs.RSA_OAEP_256,
            Algs.RSA_OAEP_384,
            Algs.RSA_OAEP_512,
            Algs.RSA1_5,
            Algs.ECDH_ES,
            Algs.ECDH_ES_A128KW,
            Algs.ECDH_ES_A192KW,
            Algs.ECDH_ES_A256KW,
            Algs.X25519,
            Algs.X448,
            Algs.A128KW,
            Algs.A192KW,
            Algs.A256KW,
            Algs.DIR,
            Algs.A128GCMKW,
            Algs.A192GCMKW,
            Algs.A256GCMKW,
            Algs.PBES2_HS256_A128KW,
            Algs.PBES2_HS384_A192KW,
            Algs.PBES2_HS512_A256KW,
        ].includes(algorithmIdentifier)
    ) {
        return "enc"
    }

    return "sig"
}

const getJoseImportAlgorithm = (alg: Algs) => {
    switch (alg) {
        case Algs.Ed25519:
            return Algs.EdDSA
        case Algs.RSAPSS:
        case Algs.RSA_PSS:
            return Algs.PS256
        case Algs.RSA1_5:
            return Algs.RSA_OAEP
        case Algs.X25519:
            return Algs.ECDH_ES
        default:
            return alg
    }
}

const getJoseKeyGenerationConfig = (algorithmIdentifier: Algs, keySize?: number) => {
    switch (algorithmIdentifier) {
        case Algs.RS256:
        case Algs.RS384:
        case Algs.RS512:
        case Algs.PS256:
        case Algs.PS384:
        case Algs.PS512:
        case Algs.RSA_OAEP:
        case Algs.RSA_OAEP_256:
        case Algs.RSA_OAEP_384:
        case Algs.RSA_OAEP_512:
            return {
                alg: algorithmIdentifier,
                options: {
                    extractable: true,
                    /* v8 ignore next */
                    modulusLength: keySize || 2048,
                },
            }
        case Algs.RSAPSS:
        case Algs.RSA_PSS:
            return {
                alg: Algs.PS256,
                options: {
                    extractable: true,
                    /* v8 ignore next */
                    modulusLength: keySize || 2048,
                },
            }
        case Algs.RSA1_5:
            return {
                alg: Algs.RSA_OAEP,
                options: {
                    extractable: true,
                    /* v8 ignore next */
                    modulusLength: keySize || 2048,
                },
            }
        case Algs.ES256:
        case Algs.ES384:
        case Algs.ES512:
            return {
                alg: algorithmIdentifier,
                options: {
                    extractable: true,
                },
            }
        case Algs.EdDSA:
        case Algs.Ed25519:
            return {
                alg: Algs.EdDSA,
                options: {
                    extractable: true,
                    crv: "Ed25519",
                },
            }
        case Algs.X25519:
            return {
                alg: Algs.ECDH_ES,
                options: {
                    extractable: true,
                    crv: "X25519",
                },
            }
        case Algs.ECDH_ES:
        case Algs.ECDH_ES_A128KW:
        case Algs.ECDH_ES_A192KW:
        case Algs.ECDH_ES_A256KW:
            return {
                alg: Algs.ECDH_ES,
                options: {
                    extractable: true,
                },
            }
        default:
            return null
    }
}

const getNodeKeyGenerationConfig = (algorithmIdentifier: Algs, keySize?: number) => {
    switch (algorithmIdentifier) {
        case Algs.RS256:
        case Algs.RS384:
        case Algs.RS512:
        case Algs.PS256:
        case Algs.PS384:
        case Algs.PS512:
        case Algs.RSAPSS:
        case Algs.RSA_PSS:
        case Algs.RSA_OAEP:
        case Algs.RSA_OAEP_256:
        case Algs.RSA_OAEP_384:
        case Algs.RSA_OAEP_512:
        case Algs.RSA1_5:
            return {
                type: "rsa",
                options: {
                    /* v8 ignore next */
                    modulusLength: keySize || 2048,
                },
            }
        case Algs.ES256:
            return {
                type: "ec",
                options: {
                    namedCurve: "prime256v1",
                },
            }
        case Algs.ES384:
            return {
                type: "ec",
                options: {
                    namedCurve: "secp384r1",
                },
            }
        case Algs.ES512:
            return {
                type: "ec",
                options: {
                    namedCurve: "secp521r1",
                },
            }
        case Algs.ECDH_ES:
        case Algs.ECDH_ES_A128KW:
        case Algs.ECDH_ES_A192KW:
        case Algs.ECDH_ES_A256KW:
            return {
                type: "ec",
                options: {
                    namedCurve: "prime256v1",
                },
            }
        case Algs.EdDSA:
        case Algs.Ed25519:
            return {
                type: "ed25519",
                options: {},
            }
        case Algs.X25519:
            return {
                type: "x25519",
                options: {},
            }
        /* v8 ignore next 2 */
        default:
            return null
    }
}

const getKeyPairWithNodeCrypto = async (
    algorithmIdentifier: Algs,
    keyFormat: "pem" | "jwk",
    keySize?: number,
): Promise<IKeyPair | null> => {
    const nodeConfig = getNodeKeyGenerationConfig(algorithmIdentifier, keySize)
    /* v8 ignore next 3 */
    if (!nodeConfig) {
        return null
    }

    const crypto = await import("node:crypto")
    const { publicKey, privateKey } = crypto.generateKeyPairSync(
        nodeConfig.type as any,
        nodeConfig.options as any,
    ) as unknown as {
        publicKey: KeyObject
        privateKey: KeyObject
    }
    const kid = bytesToHex(getRandomBytes(KID_BYTE_LENGTH))

    if (keyFormat === "pem") {
        return {
            publicKey: publicKey.export({
                format: "pem",
                type: "spki",
            }) as any,
            privateKey: privateKey.export({
                format: "pem",
                type: "pkcs8",
            }) as any,
            kid,
        }
    }

    const metadata = createKeyMetadata(algorithmIdentifier, kid)
    return {
        publicKey: {
            ...(publicKey.export({
                format: "jwk",
            }) as any),
            ...metadata,
        } as any,
        privateKey: {
            ...(privateKey.export({
                format: "jwk",
            }) as any),
            ...metadata,
        } as any,
        kid,
    }
}

const createKeyMetadata = (algorithmIdentifier: Algs, kid: string) => ({
    kid,
    use: getJwkUse(algorithmIdentifier),
    alg: normalizedJwtAlg(algorithmIdentifier),
})

const getSymmetricKeySize = (algorithmIdentifier: Algs, keySize?: number) => {
    if (keySize) {
        return Math.max(Math.floor(keySize / 8), 16)
    }

    switch (algorithmIdentifier) {
        case Algs.HS384:
            return 48
        case Algs.HS512:
            return 64
        case Algs.A192KW:
        case Algs.A192GCMKW:
        case Algs.PBES2_HS384_A192KW:
            return 24
        case Algs.A256KW:
        case Algs.A256GCMKW:
        case Algs.PBES2_HS512_A256KW:
            return 32
        case Algs.HS256:
        case Algs.A128KW:
        case Algs.A128GCMKW:
        case Algs.PBES2_HS256_A128KW:
            return 32
        default:
            return 32
    }
}

export const signJwtWithPrivateKey = async (
    payload: Record<string, unknown>,
    alg: Algs,
    privateKey: string | any,
    opts: ISignJwtOpts = {},
    altOpts: { keyId?: string } = {},
) => {
    if (opts.kid !== undefined && altOpts.keyId !== undefined && opts.kid !== altOpts.keyId) {
        throw new JsonWebTokenError("kid and keyId disagree")
    }

    const protectedHeaders: JWTHeaderParameters = {
        alg: normalizedJwtAlg(alg),
        typ: "JWT",
    }
    const headerKid = opts.kid ?? altOpts.keyId
    if (headerKid !== undefined) {
        protectedHeaders.kid = headerKid
    }

    if (
        (alg === Algs.HS256 || alg === Algs.HS384 || alg === Algs.HS512) &&
        typeof privateKey === "string" &&
        !privateKey.includes("-----BEGIN")
    ) {
        return signHmacJwt(payload, alg, privateKey, protectedHeaders)
    }

    if (isMlDsaAlgorithm(alg)) {
        return signMlDsaJwt({
            payload,
            alg,
            privateKey,
            protectedHeaders,
        })
    }

    if (isPortableAlgorithm(alg) || (await needsPortableEdDsa(alg, privateKey))) {
        return signPortableJwt({
            payload,
            alg,
            privateKey,
            protectedHeaders,
        })
    }

    const joseAlg = getJoseImportAlgorithm(alg)
    let privateKeyObj: CryptoKey | Uint8Array
    if (privateKey?.kty) {
        privateKeyObj = await cachedImportJwk(privateKey, joseAlg)
    } else {
        try {
            privateKeyObj = await cachedImportPkcs8(privateKey, joseAlg)
        } catch (error) {
            if ([Algs.HS256, Algs.HS384, Algs.HS512].includes(alg)) {
                privateKeyObj = strToUint8Array(privateKey)
            } else {
                throw error
            }
        }
    }

    return await new SignJWT(payload as JWTPayload)
        .setProtectedHeader(protectedHeaders)
        .sign(privateKeyObj)
}

export const getKeyPair = async ({
    keyFormat = "jwk",
    algorithmIdentifier,
    keySize,
}: IGetKeyPair): Promise<IKeyPair> => {
    if (isMlDsaAlgorithm(algorithmIdentifier)) {
        return createMlDsaKeyPair(algorithmIdentifier, keyFormat) as unknown as Promise<IKeyPair>
    }

    if (isPortableAlgorithm(algorithmIdentifier)) {
        return createPortableKeyPair(algorithmIdentifier, keyFormat) as Promise<IKeyPair>
    }

    if (
        [
            Algs.HS256,
            Algs.HS384,
            Algs.HS512,
            Algs.A128KW,
            Algs.A192KW,
            Algs.A256KW,
            Algs.DIR,
            Algs.A128GCMKW,
            Algs.A192GCMKW,
            Algs.A256GCMKW,
            Algs.PBES2_HS256_A128KW,
            Algs.PBES2_HS384_A192KW,
            Algs.PBES2_HS512_A256KW,
        ].includes(algorithmIdentifier)
    ) {
        const kid = bytesToHex(getRandomBytes(KID_BYTE_LENGTH))
        if (keyFormat === "pem") {
            const secret = bytesToHex(
                getRandomBytes(getSymmetricKeySize(algorithmIdentifier, keySize)),
            )
            return {
                publicKey: secret as any,
                privateKey: secret as any,
                kid,
            }
        }

        const secret = bytesToBase64Url(
            getRandomBytes(getSymmetricKeySize(algorithmIdentifier, keySize)),
        )
        const jwk = {
            kty: JwtKeyTypes.OCTET,
            k: secret,
            ...createKeyMetadata(algorithmIdentifier, kid),
        }

        return {
            publicKey: jwk as any,
            privateKey: jwk as any,
            kid,
        }
    }

    const joseConfig = getJoseKeyGenerationConfig(algorithmIdentifier, keySize)
    if (!joseConfig) {
        throw new Error(`Unsupported algorithm ${algorithmIdentifier}`)
    }

    let publicKey: CryptoKey
    let privateKey: CryptoKey

    try {
        ;({ publicKey, privateKey } = await generateJoseKeyPair(joseConfig.alg, joseConfig.options))
    } catch (error) {
        const fallbackKeyPair = await getKeyPairWithNodeCrypto(
            algorithmIdentifier,
            keyFormat,
            keySize,
        )
        /* v8 ignore next 5 */
        if (fallbackKeyPair) {
            return fallbackKeyPair
        }
        throw error
    }
    const kid = bytesToHex(getRandomBytes(KID_BYTE_LENGTH))

    if (keyFormat === "pem") {
        return {
            publicKey: (await exportSPKI(publicKey)) as any,
            privateKey: (await exportPKCS8(privateKey)) as any,
            kid,
        }
    }

    const metadata = createKeyMetadata(algorithmIdentifier, kid)
    return {
        publicKey: {
            ...(await exportJWK(publicKey)),
            ...metadata,
        } as any,
        privateKey: {
            ...(await exportJWK(privateKey)),
            ...metadata,
        } as any,
        kid,
    }
}
