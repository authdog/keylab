/**
 * Standard JOSE goes through nosecrypto. Node and Bun use KeyObjects.
 * Browsers and Workers, including a Worker with Node.js compatibility, use
 * WebCrypto. Importing this module does not load node:crypto.
 */
import {
    type JWK,
    type JWTHeaderParameters,
    createLocalJWKSet as noseCreateLocalJWKSet,
    importJWK as noseImportJWK,
} from "nosecrypto"

export {
    CompactEncrypt,
    compactDecrypt,
    exportJWK,
    exportPKCS8,
    exportSPKI,
    generateKeyPair,
    importPKCS8,
    importSPKI,
    jwtVerify,
    SignJWT,
} from "nosecrypto"

export const importJWK = (jwk: object, alg?: string) => noseImportJWK(jwk as JWK, alg)

export const createLocalJWKSet = (jwks: { keys: readonly object[] }) => {
    return (protectedHeader: object) =>
        noseCreateLocalJWKSet({ keys: [...jwks.keys] as JWK[] })(
            protectedHeader as JWTHeaderParameters,
        )
}
