import { KeyObject } from "node:crypto"
import { useBackend } from "nosecrypto"
import { afterEach, expect, it } from "vitest"
import {
    CompactEncrypt,
    createLocalJWKSet,
    exportJWK,
    generateKeyPair,
    jwtVerify,
    SignJWT,
} from "./runtime"

const exp = () => Math.floor(Date.now() / 1000) + 60

const scope = globalThis as {
    window?: object
    document?: object
    navigator: { userAgent: string }
}

afterEach(() => {
    delete scope.window
    delete scope.document
    Reflect.deleteProperty(scope.navigator, "userAgent")
    useBackend("auto")
})

it("signs and verifies with key objects on node", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256")
    expect(publicKey).toBeInstanceOf(KeyObject)
    const token = await new SignJWT({ sub: "nose", exp: exp() })
        .setProtectedHeader({ alg: "ES256", kid: "k" })
        .sign(privateKey)
    const jwk = { ...(await exportJWK(publicKey)), kid: "k" }
    const verified = await jwtVerify(token, createLocalJWKSet({ keys: [jwk] }))
    expect(verified.payload.sub).toBe("nose")
})

it("uses webcrypto when the global is a browser or a Cloudflare Worker", async () => {
    scope.window = {}
    scope.document = {}
    useBackend("auto")
    const browserKey = await generateKeyPair("ES256")
    expect(browserKey.publicKey).toBeInstanceOf(CryptoKey)
    delete scope.window
    delete scope.document

    const userAgent = Object.getOwnPropertyDescriptor(scope.navigator, "userAgent")
    Object.defineProperty(scope.navigator, "userAgent", {
        configurable: true,
        get: () => "Cloudflare-Workers",
    })
    useBackend("auto")
    try {
        const workerKey = await generateKeyPair("ES256")
        expect(workerKey.publicKey).toBeInstanceOf(CryptoKey)
    } finally {
        if (userAgent) {
            Object.defineProperty(scope.navigator, "userAgent", userAgent)
        } else {
            Reflect.deleteProperty(scope.navigator, "userAgent")
        }
    }
})

it("requires a protected header before signing or encrypting", async () => {
    const { privateKey } = await generateKeyPair("ES256")
    await expect(new SignJWT({ sub: "x" }).sign(privateKey)).rejects.toThrow()
    await expect(new CompactEncrypt(new Uint8Array([1])).encrypt(privateKey)).rejects.toThrow()
})
