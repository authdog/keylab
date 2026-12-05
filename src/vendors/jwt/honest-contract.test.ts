import { createHmac } from "node:crypto"
import { exportJWK, exportSPKI, SignJWT } from "jose"
import { expect, it, vi } from "vitest"
import {
    InvalidSignatureError,
    JsonWebTokenError,
    MalformedTokenError,
    TokenExpiredError,
} from "../../errors"
import {
    JwtAlgorithmsEnum as Algs,
    checkTokenValidness,
    createJwtHandler,
    createJwtMiddleware,
    getKeyPair,
    JwtParts,
    makePublicKey,
    parseJwt,
    signJwtWithPrivateKey,
    verifyTokenWithPublicKey,
} from "../../index"
import type { IJwkRecordVisible } from "../jwks/jwks-types"
import type { IJwkPrivateKey } from "./interfaces"

const SECRET = "honest-contract-secret"
const now = () => Math.floor(Date.now() / 1000)
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")

const signHs = (payload: Record<string, unknown>, kid?: string) =>
    signJwtWithPrivateKey(
        { exp: now() + 60, ...payload },
        Algs.HS256,
        SECRET,
        kid === undefined ? {} : { kid },
    )

it("enforces issuer and audience on the high-level verify job and both adapters", async () => {
    const token = await signHs({ iss: "issuer-a", aud: ["web-app", "api"] })
    const credentials = { secret: SECRET, requiredIssuer: "issuer-a", requiredAudiences: ["api"] }

    await expect(checkTokenValidness(token, credentials)).resolves.toBe(true)
    await expect(
        checkTokenValidness(token, { secret: SECRET, requiredIssuer: "issuer-b" }),
    ).rejects.toBeInstanceOf(JsonWebTokenError)
    await expect(
        checkTokenValidness(token, { secret: SECRET, requiredAudiences: ["other"] }),
    ).rejects.toBeInstanceOf(JsonWebTokenError)
    await expect(
        checkTokenValidness(token, {
            secret: SECRET,
            requiredIssuer: "issuer-a",
            domainUri: "https://unused.example",
            jwksLocalSet: { kty: "RSA" },
        }),
    ).resolves.toBe(true)

    const keyPair = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.ES256,
        keySize: 256,
    })
    const asymmetric = await signJwtWithPrivateKey(
        { exp: now() + 60, iss: "issuer-a", aud: "web-app" },
        Algs.ES256,
        keyPair.privateKey,
    )
    const adhoc = [keyPair.publicKey as unknown as IJwkRecordVisible] as [IJwkRecordVisible]
    await expect(
        checkTokenValidness(asymmetric, { adhoc, requiredIssuer: "issuer-b" }),
    ).rejects.toBeInstanceOf(JsonWebTokenError)
    await expect(
        checkTokenValidness(asymmetric, { adhoc, requiredAudiences: ["web-app"] }),
    ).resolves.toBeTruthy()

    const middleware = createJwtMiddleware({ secret: SECRET, requiredIssuer: "issuer-b" })
    const req = { headers: { authorization: `Bearer ${token}` } } as any
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as any
    const next = vi.fn()
    await middleware(req, res, next)
    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(401)

    const skewed = await signJwtWithPrivateKey({ exp: now() - 1 }, Algs.HS256, SECRET)
    const skewMiddleware = createJwtMiddleware({ secret: SECRET, clockTolerance: 5 })
    const skewReq = { headers: { authorization: `Bearer ${skewed}` } } as any
    const skewRes = { status: vi.fn().mockReturnThis(), json: vi.fn() } as any
    const skewNext = vi.fn()
    await skewMiddleware(skewReq, skewRes, skewNext)
    expect(skewNext).toHaveBeenCalled()

    const handler = createJwtHandler({ secret: SECRET, requiredAudiences: ["missing"] })
    const result = await handler({ headers: { authorization: `Bearer ${token}` } })
    expect(result.success).toBe(false)
    expect(result.error).toBeInstanceOf(JsonWebTokenError)
})

it("writes the documented key id to the protected header", async () => {
    const fourth = await signHs({ sub: "user" }, "key-1")
    expect(parseJwt(fourth, JwtParts.HEADER).kid).toBe("key-1")
    expect(parseJwt(fourth).kid).toBeUndefined()

    const fifth = await signJwtWithPrivateKey(
        { exp: now() + 60, sub: "user" },
        Algs.HS256,
        SECRET,
        {},
        { keyId: "key-1" },
    )
    expect(parseJwt(fifth, JwtParts.HEADER).kid).toBe("key-1")

    const same = await signJwtWithPrivateKey(
        { exp: now() + 60 },
        Algs.HS256,
        SECRET,
        { kid: "key-1" },
        { keyId: "key-1" },
    )
    expect(parseJwt(same, JwtParts.HEADER).kid).toBe("key-1")

    await expect(
        signJwtWithPrivateKey(
            { exp: now() + 60 },
            Algs.HS256,
            SECRET,
            { kid: "a" },
            { keyId: "b" },
        ),
    ).rejects.toBeInstanceOf(JsonWebTokenError)

    const kept = await signJwtWithPrivateKey(
        { exp: now() + 60, kid: "payload-kid" },
        Algs.HS256,
        SECRET,
        { kid: "header-kid" },
    )
    expect(parseJwt(kept).kid).toBe("payload-kid")
    expect(parseJwt(kept, JwtParts.HEADER).kid).toBe("header-kid")
})

it("rejects unknown critical extensions before accepting a payload", async () => {
    const header = (alg: string, crit: unknown) =>
        `${encode({ alg, crit })}.${encode({ exp: now() + 60 })}.sig`

    await expect(
        checkTokenValidness(header("HS256", ["bork"]), { secret: SECRET }),
    ).rejects.toThrow("critical extension is not supported")
    await expect(
        checkTokenValidness(header("ES256", ["bork"]), {
            adhoc: [{ kty: "RSA", kid: "k", use: "sig", alg: "ES256", n: "n", e: "AQAB" }],
        }),
    ).rejects.toThrow("critical extension is not supported")
    await expect(
        verifyTokenWithPublicKey(header("ES256K", ["bork"]), { kty: "EC" }),
    ).rejects.toThrow("critical extension is not supported")
    await expect(
        verifyTokenWithPublicKey(header("ML-DSA-65", ["bork"]), { kty: "AKP" }),
    ).rejects.toThrow("critical extension is not supported")
    await expect(
        checkTokenValidness(header("HS256", "bork"), { secret: SECRET }),
    ).rejects.toBeInstanceOf(MalformedTokenError)

    const hmac = (header: Record<string, unknown>, payload: Record<string, unknown>) => {
        const headerPart = encode(header)
        const payloadPart = encode(payload)
        const signingInput = `${headerPart}.${payloadPart}`
        const signature = createHmac("sha256", SECRET).update(signingInput).digest("base64url")
        return `${signingInput}.${signature}`
    }

    await expect(
        checkTokenValidness(hmac({ alg: "HS256", crit: [] }, { exp: now() + 60 }), {
            secret: SECRET,
        }),
    ).resolves.toBe(true)
    await expect(
        checkTokenValidness(hmac({ alg: "HS256", crit: [] }, {}), { secret: SECRET }),
    ).resolves.toBe(false)
    const validEmpty = hmac({ alg: "HS256", crit: [] }, { exp: now() + 60 })
    const parts = validEmpty.split(".")
    const sig = Buffer.from(parts[2], "base64url")
    sig[0] ^= 0xff
    const broken = `${parts[0]}.${parts[1]}.${sig.toString("base64url")}`
    await expect(checkTokenValidness(broken, { secret: SECRET })).resolves.toBe(false)

    const signEmptyCrit = async (
        headerAlg: string,
        privateKey: CryptoKey,
        algorithm: AlgorithmIdentifier | RsaPssParams | EcdsaParams,
    ) => {
        const headerPart = encode({ alg: headerAlg, crit: [] })
        const payloadPart = encode({ exp: now() + 60 })
        const signature = Buffer.from(
            await crypto.subtle.sign(
                algorithm,
                privateKey,
                new TextEncoder().encode(`${headerPart}.${payloadPart}`),
            ),
        ).toString("base64url")
        return `${headerPart}.${payloadPart}.${signature}`
    }

    const esPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
        "sign",
        "verify",
    ])
    const esToken = await signEmptyCrit("ES256", esPair.privateKey, {
        name: "ECDSA",
        hash: "SHA-256",
    })
    await expect(
        verifyTokenWithPublicKey(esToken, await exportJWK(esPair.publicKey)),
    ).resolves.toMatchObject({ payload: { exp: expect.any(Number) } })
    const esParts = esToken.split(".")
    const esSig = Buffer.from(esParts[2], "base64url")
    esSig[0] ^= 0xff
    const esBroken = `${esParts[0]}.${esParts[1]}.${esSig.toString("base64url")}`
    await expect(
        verifyTokenWithPublicKey(esBroken, await exportJWK(esPair.publicKey)),
    ).rejects.toBeInstanceOf(InvalidSignatureError)

    const psPair = await crypto.subtle.generateKey(
        {
            name: "RSA-PSS",
            modulusLength: 2048,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: "SHA-256",
        },
        true,
        ["sign", "verify"],
    )
    const psToken = await signEmptyCrit("PS256", psPair.privateKey, {
        name: "RSA-PSS",
        hash: "SHA-256",
        saltLength: 32,
    })
    await expect(
        verifyTokenWithPublicKey(psToken, await exportSPKI(psPair.publicKey)),
    ).resolves.toMatchObject({ payload: { exp: expect.any(Number) } })

    const edPair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])
    const edToken = await signEmptyCrit("EdDSA", edPair.privateKey, { name: "Ed25519" })
    await expect(
        verifyTokenWithPublicKey(edToken, await exportJWK(edPair.publicKey)),
    ).resolves.toMatchObject({ payload: { exp: expect.any(Number) } })
})

it("rejects encryption names used as signature algorithms", async () => {
    for (const alg of ["dir", "A256KW", "RSA1_5", "A256GCM"]) {
        const token = `${encode({ alg })}.${encode({ exp: now() + 60 })}.sig`
        await expect(checkTokenValidness(token, { secret: SECRET })).rejects.toThrow(
            "invalid algorithm",
        )
    }
})

it("allows a bounded clock skew and still rejects a wrong secret", async () => {
    const recent = await signJwtWithPrivateKey({ exp: now() - 1 }, Algs.HS256, SECRET)
    await expect(checkTokenValidness(recent, { secret: SECRET })).rejects.toBeInstanceOf(
        TokenExpiredError,
    )
    await expect(checkTokenValidness(recent, { secret: SECRET, clockTolerance: 5 })).resolves.toBe(
        true,
    )

    const older = await signJwtWithPrivateKey({ exp: now() - 6 }, Algs.HS256, SECRET)
    await expect(
        checkTokenValidness(older, { secret: SECRET, clockTolerance: 5 }),
    ).rejects.toBeInstanceOf(TokenExpiredError)

    const early = await signJwtWithPrivateKey(
        { exp: now() + 120, nbf: now() + 30 },
        Algs.HS256,
        SECRET,
    )
    await expect(checkTokenValidness(early, { secret: SECRET })).rejects.toThrow(
        '"nbf" claim timestamp check failed',
    )
    await expect(checkTokenValidness(early, { secret: SECRET, clockTolerance: 60 })).resolves.toBe(
        true,
    )
    await expect(checkTokenValidness(early, { secret: "wrong", clockTolerance: 60 })).resolves.toBe(
        false,
    )
    await expect(
        checkTokenValidness(recent, { secret: SECRET, clockTolerance: 1.5 }),
    ).rejects.toBeInstanceOf(JsonWebTokenError)

    const keyPair = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.ES256K,
        keySize: 256,
    })
    const portable = await signJwtWithPrivateKey(
        { exp: now() - 1 },
        Algs.ES256K,
        keyPair.privateKey,
    )
    await expect(
        verifyTokenWithPublicKey(portable, keyPair.publicKey, { clockTolerance: 5 }),
    ).resolves.toBeTruthy()
    await expect(
        verifyTokenWithPublicKey(portable, keyPair.publicKey, { clockTolerance: -1 }),
    ).rejects.toBeInstanceOf(JsonWebTokenError)
})

it("exports makePublicKey and keeps each generated public key usable", async () => {
    const packageEntry = await import("../../index")
    expect(packageEntry.makePublicKey).toBe(makePublicKey)
    expect("verifyHSTokenWithSecretString" in packageEntry).toBe(false)
    expect("checkJwtFields" in packageEntry).toBe(false)

    const rsa = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.RS256,
        keySize: 2048,
    })
    const ec = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.ES256,
        keySize: 256,
    })
    const okp = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.EdDSA,
        keySize: 256,
    })
    const akp = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.ML_DSA_65,
        keySize: 256,
    })
    const oct = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.HS256,
        keySize: 256,
    })

    for (const key of [rsa, ec, okp, akp]) {
        const pub = makePublicKey(key.privateKey as IJwkPrivateKey)
        for (const field of ["d", "p", "q", "dp", "dq", "qi", "priv", "k"]) {
            expect(pub).not.toHaveProperty(field)
        }
        const algorithm =
            key === akp
                ? Algs.ML_DSA_65
                : key === okp
                  ? Algs.EdDSA
                  : key === ec
                    ? Algs.ES256
                    : Algs.RS256
        const token = await signJwtWithPrivateKey({ exp: now() + 60 }, algorithm, key.privateKey)
        await expect(verifyTokenWithPublicKey(token, pub as never)).resolves.toBeTruthy()
    }

    expect(makePublicKey(oct.privateKey as IJwkPrivateKey)).not.toHaveProperty("k")
})

it("identifies newly signed tokens as JWTs without requiring the header", async () => {
    const cases: Array<[Algs, Awaited<ReturnType<typeof getKeyPair>> | string]> = [
        [Algs.HS256, SECRET],
        [
            Algs.ES256,
            await getKeyPair({ keyFormat: "jwk", algorithmIdentifier: Algs.ES256, keySize: 256 }),
        ],
        [
            Algs.ES256K,
            await getKeyPair({ keyFormat: "jwk", algorithmIdentifier: Algs.ES256K, keySize: 256 }),
        ],
        [
            Algs.ML_DSA_65,
            await getKeyPair({
                keyFormat: "jwk",
                algorithmIdentifier: Algs.ML_DSA_65,
                keySize: 256,
            }),
        ],
    ]

    for (const [alg, key] of cases) {
        const privateKey = typeof key === "string" ? key : key.privateKey
        const token = await signJwtWithPrivateKey({ exp: now() + 60, sub: alg }, alg, privateKey)
        const header = parseJwt(token, JwtParts.HEADER)
        expect(header.typ).toBe("JWT")
        expect(header.type).toBeUndefined()
    }

    const secretKey = new TextEncoder().encode(SECRET)
    const untyped = await new SignJWT({ exp: now() + 60 })
        .setProtectedHeader({ alg: "HS256" })
        .sign(secretKey)
    const legacy = await new SignJWT({ exp: now() + 60 })
        .setProtectedHeader({ alg: "HS256", type: "jwt" })
        .sign(secretKey)
    await expect(checkTokenValidness(untyped, { secret: SECRET })).resolves.toBe(true)
    await expect(checkTokenValidness(legacy, { secret: SECRET })).resolves.toBe(true)
})
