import { expect, it } from "vitest"
import { chooseHmacBackend, signHmacJwt, useHmacBackend, verifyHmac } from "./hmac"
import { base64UrlToBytes } from "./utils"

it("chooses node or webcrypto", () => {
    expect(chooseHmacBackend(true)).toBe("node")
    expect(chooseHmacBackend(false)).toBe("subtle")
})

it("rejects a signature of the wrong length", async () => {
    expect(await verifyHmac("secret", "HS256", "a.b", new Uint8Array([1]))).toBe(false)
})

it("signs and verifies with webcrypto when asked", async () => {
    useHmacBackend("subtle")
    try {
        const headers = { alg: "HS256", typ: "JWT" }
        const payload = { exp: Math.floor(Date.now() / 1000) + 60 }
        const first = await signHmacJwt(payload, "HS256", "secret", headers)
        const second = await signHmacJwt(payload, "HS256", "secret", headers)
        expect(first).toBe(second)
        const [header, body, signature] = first.split(".")
        const signingInput = `${header}.${body}`
        const bytes = base64UrlToBytes(signature)
        expect(await verifyHmac("secret", "HS256", signingInput, bytes)).toBe(true)
        expect(await verifyHmac("secret", "HS256", signingInput, bytes)).toBe(true)
        expect(await verifyHmac("other", "HS256", signingInput, bytes)).toBe(false)
    } finally {
        useHmacBackend("node")
    }
})
