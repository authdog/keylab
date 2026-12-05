import { generateKeyPairSync, sign } from "node:crypto"
import { expect, it } from "vitest"
import { InvalidSignatureError } from "../../errors/invalid-signature"
import { verifyEmptyCritCompact } from "./empty-crit"

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
const future = () => Math.floor(Date.now() / 1000) + 60

it("verifies empty crit node signatures for Ed25519 and RS256", async () => {
    const ed = generateKeyPairSync("ed25519")
    const edHeader = encode({ alg: "Ed25519", crit: [] })
    const edPayload = encode({ exp: future() })
    const edSigning = `${edHeader}.${edPayload}`
    const edSignature = sign(null, Buffer.from(edSigning), ed.privateKey)
    const edToken = `${edSigning}.${edSignature.toString("base64url")}`
    await expect(verifyEmptyCritCompact(edToken, [ed.publicKey])).resolves.toMatchObject({
        payload: { exp: expect.any(Number) },
    })

    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 })
    const rsaHeader = encode({ alg: "RS256", crit: [] })
    const rsaPayload = encode({ exp: future() })
    const rsaSigning = `${rsaHeader}.${rsaPayload}`
    const rsaSignature = sign("sha256", Buffer.from(rsaSigning), rsa.privateKey)
    const rsaToken = `${rsaSigning}.${rsaSignature.toString("base64url")}`
    await expect(verifyEmptyCritCompact(rsaToken, [rsa.publicKey])).resolves.toMatchObject({
        payload: { exp: expect.any(Number) },
    })
})

it("verifies an empty crit webcrypto signature", async () => {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
        "sign",
        "verify",
    ])
    const header = encode({ alg: "ES256", crit: [] })
    const payload = encode({ exp: future() })
    const signing = `${header}.${payload}`
    const signature = new Uint8Array(
        await crypto.subtle.sign(
            { name: "ECDSA", hash: "SHA-256" },
            pair.privateKey,
            new TextEncoder().encode(signing),
        ),
    )
    await expect(
        verifyEmptyCritCompact(`${signing}.${Buffer.from(signature).toString("base64url")}`, [
            pair.publicKey,
        ]),
    ).resolves.toMatchObject({ payload: { exp: expect.any(Number) } })
})

it("rejects an empty crit token when no key can verify it", async () => {
    const { publicKey } = generateKeyPairSync("ed25519")
    const header = encode({ alg: "none", crit: [] })
    const payload = encode({ exp: future() })
    const token = `${header}.${payload}.${encode("x")}`

    await expect(verifyEmptyCritCompact(token, [publicKey])).rejects.toBeInstanceOf(
        InvalidSignatureError,
    )
    await expect(verifyEmptyCritCompact(token, [{}])).rejects.toBeInstanceOf(InvalidSignatureError)
})
