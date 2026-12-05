import { errors, type JWTVerifyResult, jwtVerify } from "jose"
import * as c from "../../constants"
import * as enums from "../../enums"
import {
    JsonWebTokenError,
    MalformedTokenError,
    TokenExpiredError,
    throwJwtError,
} from "../../errors"
import type { ICheckJwtFields, ICreateSignedJwtOptions, IcheckTokenValidnessCredentials } from ".."
import { type ITokenExtractedWithPubKey, verifyTokenWithPublicKey } from "../jwks"
import { atob } from "../ponyfills/ponyfills"
import {
    assertClaims,
    assertCriticalHeader,
    hasRequiredScopes,
    isEmptyCrit,
    normalizeClockTolerance,
} from "./claims"
import { verifyHsEmptyCrit } from "./empty-crit"
import type { IDecodedJwt } from "./interfaces"
import { signJwtWithPrivateKey } from "./jwt-sign"
import { base64UrlToBase64 } from "./utils"

/**
 *
 * @param token
 * @returns algorithm used for used
 */
export const getAlgorithmJwt = (token: string) => {
    let algorithm: string
    const headers = parseJwt(token, enums?.JwtParts?.HEADER)
    if (headers?.alg) {
        algorithm = headers.alg
    } else {
        throw new MalformedTokenError(c.JWT_MALFORMED_HEADERS)
    }
    return algorithm
}

export const checkTokenValidness = async (
    token: string,
    {
        secret,
        jwksUri,
        adhoc,
        requiredScopes,
        requiredIssuer,
        requiredAudiences,
        clockTolerance: rawClockTolerance,
        publicKey,
        jwksCache,
    }: IcheckTokenValidnessCredentials,
): Promise<boolean | ITokenExtractedWithPubKey> => {
    const clockTolerance = normalizeClockTolerance(rawClockTolerance)
    const algorithm = getAlgorithmJwt(token)
    assertCriticalHeader(parseJwt(token, enums.JwtParts.HEADER))
    const missingCredentials = []
    let extractedPayload: ITokenExtractedWithPubKey | any = null
    const claimChecks = { requiredIssuer, requiredAudiences, requiredScopes, clockTolerance }

    const algEnums = enums.JwtAlgorithmsEnum

    switch (algorithm) {
        case algEnums.HS256:
        case algEnums.HS384:
        case algEnums.HS512:
            if (!secret) {
                missingCredentials.push("secret")
            }

            if (missingCredentials.length === 0 && secret) {
                const payload = await verifyHSTokenWithSecretString(
                    token,
                    secret,
                    algEnums.HS256,
                    undefined,
                    undefined,
                    clockTolerance,
                )
                if (payload) {
                    assertClaims(payload as Record<string, unknown>, claimChecks)
                }
                extractedPayload = !!payload
                break
            } else {
                throw throwJwtError(
                    `${c.JWT_MISSING_VALIDATION_CREDENTIALS} ${JSON.stringify(missingCredentials)}`,
                )
            }
        case algEnums.RS256:
        case algEnums.RS384:
        case algEnums.RS512:
        case algEnums.ES256:
        case algEnums.ES384:
        case algEnums.ES512:
        case algEnums.PS256:
        case algEnums.PS384:
        case algEnums.PS512:
        case algEnums.EdDSA:
        case algEnums.ES256K:
        case algEnums.Ed25519:
        case algEnums.Ed448:
        case algEnums.ML_DSA_44:
        case algEnums.ML_DSA_65:
        case algEnums.ML_DSA_87:
            if (!adhoc && !jwksUri) {
                missingCredentials.push("jwksUri")
            }

            if (missingCredentials.length === 0) {
                extractedPayload = await verifyTokenWithPublicKey(
                    token,
                    adhoc ? null : (publicKey ?? null),
                    {
                        jwksUri: adhoc ? undefined : jwksUri,
                        adhoc,
                        requiredScopes,
                        requiredIssuer,
                        requiredAudiences,
                        clockTolerance,
                        jwksCache,
                    },
                )
                break
            } else {
                throw throwJwtError(
                    `${c.JWT_MISSING_VALIDATION_CREDENTIALS} ${JSON.stringify(missingCredentials)}`,
                )
            }

        default:
            throw throwJwtError(c.JWT_NON_SUPPORTED_ALGORITHM)
    }

    return extractedPayload
}

export const verifyHSTokenWithSecretString = async (
    token: string,
    secret: string,
    _: enums.JwtAlgorithmsEnum = enums.JwtAlgorithmsEnum.HS256,
    _issuer?: unknown,
    _audience?: unknown,
    clockTolerance = 0,
) => {
    const header = parseJwt(token, enums.JwtParts.HEADER)
    assertCriticalHeader(header)
    const tolerance = normalizeClockTolerance(clockTolerance)
    if (isEmptyCrit(header)) {
        return verifyHsEmptyCrit(token, secret, tolerance)
    }
    let decoded: JWTVerifyResult
    try {
        decoded = await jwtVerify(token, new TextEncoder().encode(secret), {
            clockTolerance: tolerance,
        })
    } catch (e) {
        if (e instanceof errors.JWTExpired) {
            throw new TokenExpiredError("Token has expired", new Date(Number(e.payload.exp) * 1000))
        }
        if (e instanceof errors.JWTClaimValidationFailed && e.claim === "nbf") {
            throw new JsonWebTokenError('"nbf" claim timestamp check failed')
        }
        return null
    }

    // Tokens without an exp claim are rejected.
    return decoded.payload.exp ? decoded.payload : null
}

export const checkJwtFields = (
    token: string,
    { requiredAudiences = [], requiredIssuer, requiredScopes = [] }: ICheckJwtFields,
) => {
    let validFields = true
    try {
        const parsedToken: any = parseJwt(token)
        // audience
        if (
            parsedToken?.aud &&
            typeof parsedToken?.aud === "string" &&
            requiredAudiences.length > 0
        ) {
            validFields = parsedToken?.aud === requiredAudiences[0]
        } else if (
            parsedToken?.aud &&
            Array.isArray(parsedToken?.aud) &&
            requiredAudiences.length > 0
        ) {
            validFields = requiredAudiences.every((el: string) => parsedToken?.aud.includes(el))
        }
        // issuer
        if (parsedToken?.iss && typeof parsedToken?.iss === "string" && requiredIssuer) {
            validFields &&= parsedToken?.iss === requiredIssuer
        }

        // scopes
        if (requiredScopes?.length > 0) {
            validFields &&= hasRequiredScopes(parsedToken, requiredScopes)
        }
    } catch (_e) {
        validFields = false
    }
    return validFields
}

// https://stackoverflow.com/a/38552302/8483084
/**
 *
 * @param token
 * @returns JSON payload from token passed as parameter
 */
export const parseJwt = (token: string, part: enums.JwtParts = enums.JwtParts.PAYLOAD) => {
    let indexPart = -1

    switch (part) {
        case enums.JwtParts.HEADER:
            indexPart = 0
            break
        case enums.JwtParts.PAYLOAD:
            indexPart = 1
            break
        case enums.JwtParts.SIGNATURE:
            indexPart = 2
            break
        default:
            throw throwJwtError("unknown jwt part")
    }

    const base64Url = token.split(".")[indexPart]?.trim()
    if (!base64Url) {
        throw new MalformedTokenError(c.MALFORMED_URI)
    }

    try {
        const base64 = base64UrlToBase64(base64Url)
        const jsonPayload = decodeURIComponent(
            atob(base64)
                .split(c.EMPTY_STRING)
                .map((char: string) => {
                    return `%${(`00${char.charCodeAt(0).toString(16)}`).slice(-2)}`
                })
                .join(c.EMPTY_STRING),
        )

        return JSON.parse(jsonPayload)
    } catch {
        throw new MalformedTokenError(c.MALFORMED_URI)
    }
}

export const createSignedJwt = async (
    payload: any,
    { algorithm, claims, signinOptions }: ICreateSignedJwtOptions,
): Promise<string> => {
    const algEnums = enums.JwtAlgorithmsEnum
    let token: string | undefined
    const jwtClaims: IDecodedJwt = {
        iss: claims?.iss,
        aud: claims?.aud,
        scp: claims?.scp,
        aid: claims?.aid,
        sub: claims?.sub,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000 + signinOptions?.sessionDuration * 60),
        ...(claims?.nbf !== undefined ? { nbf: claims.nbf } : {}),
        ...(claims?.jti ? { jti: claims.jti } : {}),
        ...(claims?.nonce ? { nonce: claims.nonce } : {}),
        ...(claims?.auth_time !== undefined ? { auth_time: claims.auth_time } : {}),
        ...(claims?.azp ? { azp: claims.azp } : {}),
        ...payload,
    }

    switch (algorithm) {
        case algEnums.HS256:
        case algEnums.HS384:
        case algEnums.HS512:
            token = await signJwtWithPrivateKey(jwtClaims, algorithm, signinOptions?.secret)
            break

        case algEnums.RS256:
        case algEnums.RS384:
        case algEnums.RS512:
        case algEnums.PS256:
        case algEnums.PS384:
        case algEnums.PS512:
        case algEnums.ES256:
        case algEnums.ES384:
        case algEnums.ES512:
        case algEnums.EdDSA:
        case algEnums.ES256K:
        case algEnums.ML_DSA_44:
        case algEnums.ML_DSA_65:
        case algEnums.ML_DSA_87:
        case algEnums.RSA1_5:
        case algEnums.A128KW:
        case algEnums.A192KW:
        case algEnums.A256KW:
        case algEnums.DIR:
        case algEnums.A128GCMKW:
        case algEnums.A192GCMKW:
        case algEnums.A256GCMKW:
        case algEnums.PBES2_HS256_A128KW:
        case algEnums.PBES2_HS384_A192KW:
        case algEnums.PBES2_HS512_A256KW:
            if (signinOptions?.pemPrivateKey) {
                token = await signJwtWithPrivateKey(
                    jwtClaims,
                    algorithm,
                    signinOptions.pemPrivateKey,
                )
            } else if (signinOptions?.jwkPrivateKey) {
                token = await signJwtWithPrivateKey(
                    jwtClaims,
                    algorithm,
                    signinOptions.jwkPrivateKey,
                )
            }
            break
        default:
            throw throwJwtError(c.JWT_NON_IMPLEMENTED_ALGORITHM)
    }
    return token as string
}
