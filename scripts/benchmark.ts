import { createRequire } from "node:module"
import { createSigner, createVerifier } from "fast-jwt"
import { exportJWK, exportPKCS8, exportSPKI, generateKeyPair, jwtVerify, SignJWT } from "jose"
import {
    JwtAlgorithmsEnum as Algs,
    checkTokenValidness,
    type IJwkRecordVisible,
    signJwtWithPrivateKey,
} from "../src/index.ts"

/**
 * Compares one sign or one verify at a time. Keys are prepared the way each
 * library's documentation says to reuse them:
 *
 * - keylab receives a secret string or a JWK on every call
 * - jose verifies a CryptoKey imported once
 * - jsonwebtoken receives a secret or PEM string on every call
 * - fast-jwt uses a signer and a verifier created once
 *
 * Each library signs and verifies its own token. Pass a window in milliseconds:
 * `bun run benchmark 400`
 */

const require = createRequire(import.meta.url)
const jwt = require("jsonwebtoken") as {
    sign: (
        payload: Record<string, unknown>,
        key: string,
        options: { algorithm: string; noTimestamp: boolean },
    ) => string
    verify: (token: string, key: string, options: { algorithms: string[] }) => unknown
}

const budgetMs = Number(process.argv[2] ?? 400)
if (!Number.isInteger(budgetMs) || budgetMs < 50) {
    throw new Error("Pass a window of at least 50 milliseconds: bun run benchmark 400")
}

const secret = "benchmark-shared-secret-value"
const payload = {
    sub: "user-123",
    iss: "https://issuer.example",
    aud: "web-app",
    exp: Math.floor(Date.now() / 1000) + 60 * 60,
}

type Task = () => Promise<unknown> | unknown

interface Sample {
    library: string
    operation: string
    opsPerSec: number
}

const measure = async (task: Task): Promise<number> => {
    for (let i = 0; i < 40; i++) {
        await task()
    }
    let count = 0
    const start = performance.now()
    do {
        await task()
        count++
    } while (performance.now() - start < budgetMs)
    return (count / (performance.now() - start)) * 1000
}

const assertOk = async (label: string, task: Task) => {
    const result = await task()
    if (result === false || result === null || result === undefined) {
        throw new Error(`${label} did not accept its own token`)
    }
}

const hs256 = async (): Promise<Sample[]> => {
    const secretKey = new TextEncoder().encode(secret)
    const keylabSign = () => signJwtWithPrivateKey(payload, Algs.HS256, secret)
    const keylabToken = await keylabSign()
    const joseSign = () =>
        new SignJWT(payload).setProtectedHeader({ alg: "HS256", typ: "JWT" }).sign(secretKey)
    const joseToken = await joseSign()
    const nodeSign = () => jwt.sign(payload, secret, { algorithm: "HS256", noTimestamp: true })
    const nodeToken = nodeSign()
    const fastSign = createSigner({ key: secret, algorithm: "HS256", noTimestamp: true })
    const fastVerify = createVerifier({ key: secret, algorithms: ["HS256"] })
    const fastToken = fastSign(payload)

    const cases: { library: string; operation: string; task: Task }[] = [
        { library: "keylab", operation: "HS256 sign", task: keylabSign },
        {
            library: "keylab",
            operation: "HS256 verify",
            task: () => checkTokenValidness(keylabToken, { secret }),
        },
        { library: "jose", operation: "HS256 sign", task: joseSign },
        { library: "jose", operation: "HS256 verify", task: () => jwtVerify(joseToken, secretKey) },
        { library: "jsonwebtoken", operation: "HS256 sign", task: nodeSign },
        {
            library: "jsonwebtoken",
            operation: "HS256 verify",
            task: () => jwt.verify(nodeToken, secret, { algorithms: ["HS256"] }),
        },
        { library: "fast-jwt", operation: "HS256 sign", task: () => fastSign(payload) },
        { library: "fast-jwt", operation: "HS256 verify", task: () => fastVerify(fastToken) },
    ]

    for (const entry of cases) {
        if (entry.operation.endsWith("verify")) {
            await assertOk(`${entry.library} ${entry.operation}`, entry.task)
        }
    }

    const samples: Sample[] = []
    for (const entry of cases) {
        samples.push({
            library: entry.library,
            operation: entry.operation,
            opsPerSec: await measure(entry.task),
        })
    }
    return samples
}

const asymmetric = async (algorithm: "RS256" | "ES256"): Promise<Sample[]> => {
    const { publicKey, privateKey } = await generateKeyPair(algorithm, { extractable: true })
    const privateJwk = await exportJWK(privateKey)
    const publicJwk = await exportJWK(publicKey)
    const privatePem = await exportPKCS8(privateKey)
    const publicPem = await exportSPKI(publicKey)
    const alg = algorithm === "RS256" ? Algs.RS256 : Algs.ES256

    const keylabSign = () => signJwtWithPrivateKey(payload, alg, privateJwk)
    const keylabToken = await keylabSign()
    const joseSign = () =>
        new SignJWT(payload).setProtectedHeader({ alg: algorithm, typ: "JWT" }).sign(privateKey)
    const joseToken = await joseSign()
    const nodeSign = () => jwt.sign(payload, privatePem, { algorithm, noTimestamp: true })
    const nodeToken = nodeSign()
    const fastSign = createSigner({ key: privatePem, algorithm, noTimestamp: true })
    const fastVerify = createVerifier({ key: publicPem, algorithms: [algorithm] })
    const fastToken = fastSign(payload)

    const cases: { library: string; operation: string; task: Task }[] = [
        { library: "keylab", operation: `${algorithm} sign`, task: keylabSign },
        {
            library: "keylab",
            operation: `${algorithm} verify`,
            task: () =>
                checkTokenValidness(keylabToken, {
                    adhoc: [publicJwk as IJwkRecordVisible],
                }),
        },
        { library: "jose", operation: `${algorithm} sign`, task: joseSign },
        {
            library: "jose",
            operation: `${algorithm} verify`,
            task: () => jwtVerify(joseToken, publicKey),
        },
        { library: "jsonwebtoken", operation: `${algorithm} sign`, task: nodeSign },
        {
            library: "jsonwebtoken",
            operation: `${algorithm} verify`,
            task: () => jwt.verify(nodeToken, publicPem, { algorithms: [algorithm] }),
        },
        { library: "fast-jwt", operation: `${algorithm} sign`, task: () => fastSign(payload) },
        {
            library: "fast-jwt",
            operation: `${algorithm} verify`,
            task: () => fastVerify(fastToken),
        },
    ]

    for (const entry of cases) {
        if (entry.operation.endsWith("verify")) {
            await assertOk(`${entry.library} ${entry.operation}`, entry.task)
        }
    }

    const samples: Sample[] = []
    for (const entry of cases) {
        samples.push({
            library: entry.library,
            operation: entry.operation,
            opsPerSec: await measure(entry.task),
        })
    }
    return samples
}

const formatOps = (ops: number) => Math.round(ops).toLocaleString("en-US")

const formatMicros = (ops: number) => {
    const micros = 1_000_000 / ops
    if (micros >= 100) return micros.toFixed(0)
    if (micros >= 10) return micros.toFixed(1)
    return micros.toFixed(2)
}

const printSamples = (samples: Sample[]) => {
    const operations = [...new Set(samples.map((sample) => sample.operation))]
    for (const operation of operations) {
        const group = samples.filter((sample) => sample.operation === operation)
        const baseline = group.find((sample) => sample.library === "keylab")?.opsPerSec ?? 1
        console.log(`\n${operation}`)
        console.log("library        ops/sec      µs/op    × keylab")
        for (const sample of group) {
            const relative = (sample.opsPerSec / baseline).toFixed(2)
            console.log(
                `${sample.library.padEnd(14)} ${formatOps(sample.opsPerSec).padStart(10)} ${formatMicros(sample.opsPerSec).padStart(10)} ${relative.padStart(9)}×`,
            )
        }
    }
}

const bunVersion = (globalThis as { Bun?: { version: string } }).Bun?.version
console.log(bunVersion ? `Bun ${bunVersion}` : `Node ${process.version}`)
console.log(`${process.platform} ${process.arch}, ${budgetMs} ms window, one call at a time`)

const samples = [...(await hs256()), ...(await asymmetric("RS256")), ...(await asymmetric("ES256"))]
printSamples(samples)
