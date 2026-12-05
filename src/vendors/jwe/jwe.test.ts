import { generateKeyPairSync, publicEncrypt, constants as rsaConstants } from "node:crypto"
import { exportJWK, exportPKCS8, exportSPKI, generateKeyPair } from "jose"
import { expect, it } from "vitest"
import { JweContentEncryption as Enc } from "../../enums"
import { AlgorithmMismatchError, MalformedTokenError } from "../../errors"
import { decryptJwe, encryptJwe } from "./jwe"

it("round-trips JWE with RSA-OAEP + A256GCM using PEM keys", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RSA-OAEP", {
        extractable: true,
        modulusLength: 2048,
    })
    const pubPem = await exportSPKI(publicKey)
    const privPem = await exportPKCS8(privateKey)

    const plaintext = "Hello, JWE with RSA-OAEP!"
    const jwe = await encryptJwe(plaintext, {
        alg: "RSA-OAEP",
        enc: "A256GCM",
        key: pubPem,
    })

    expect(typeof jwe).toBe("string")
    expect(jwe.split(".")).toHaveLength(5)

    const result = await decryptJwe(jwe, {
        key: privPem,
        expectedAlg: "RSA-OAEP",
    })

    expect(result.plaintext).toBe(plaintext)
    expect(result.protectedHeader.alg).toBe("RSA-OAEP")
    expect(result.protectedHeader.enc).toBe("A256GCM")
})

it("round-trips JWE with RSA-OAEP + A256GCM using JWK keys", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RSA-OAEP", {
        extractable: true,
        modulusLength: 2048,
    })
    const pubJwk = await exportJWK(publicKey)
    const privJwk = await exportJWK(privateKey)

    const plaintext = "Hello, JWE with JWK!"
    const jwe = await encryptJwe(plaintext, {
        alg: "RSA-OAEP",
        enc: "A128CBC-HS256",
        key: pubJwk,
    })

    const result = await decryptJwe(jwe, {
        key: privJwk,
        expectedAlg: "RSA-OAEP",
    })

    expect(result.plaintext).toBe(plaintext)
})

it("round-trips JWE with ECDH-ES using JWK keys", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ECDH-ES", {
        extractable: true,
    })
    const pubJwk = await exportJWK(publicKey)
    const privJwk = await exportJWK(privateKey)

    const plaintext = "Encrypted with ECDH-ES"
    const jwe = await encryptJwe(plaintext, {
        alg: "ECDH-ES",
        enc: "A256GCM",
        key: pubJwk,
    })

    const result = await decryptJwe(jwe, {
        key: privJwk,
        expectedAlg: "ECDH-ES",
    })

    expect(result.plaintext).toBe(plaintext)
})

it("round-trips JWE with symmetric key (dir + A256GCM)", async () => {
    const secret = crypto.getRandomValues(new Uint8Array(32))

    const plaintext = "Symmetric JWE test"
    const jwe = await encryptJwe(plaintext, {
        alg: "dir",
        enc: "A256GCM",
        key: secret,
    })

    const result = await decryptJwe(jwe, {
        key: secret,
        expectedAlg: "dir",
    })

    expect(result.plaintext).toBe(plaintext)
})

it("rejects decryption with wrong key", async () => {
    const { publicKey } = await generateKeyPair("RSA-OAEP", {
        extractable: true,
        modulusLength: 2048,
    })
    const pubJwk = await exportJWK(publicKey)

    const { privateKey: wrongPrivateKey } = await generateKeyPair("RSA-OAEP", {
        extractable: true,
        modulusLength: 2048,
    })
    const wrongPrivJwk = await exportJWK(wrongPrivateKey)

    const jwe = await encryptJwe("secret data", {
        alg: "RSA-OAEP",
        enc: "A256GCM",
        key: pubJwk,
    })

    await expect(
        decryptJwe(jwe, {
            key: wrongPrivJwk,
            expectedAlg: "RSA-OAEP",
        }),
    ).rejects.toThrow()
})

it("propagates kid in JWE header", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RSA-OAEP", {
        extractable: true,
        modulusLength: 2048,
    })
    const pubJwk = await exportJWK(publicKey)
    const privJwk = await exportJWK(privateKey)

    const jwe = await encryptJwe("kid test", {
        alg: "RSA-OAEP",
        enc: "A256GCM",
        key: pubJwk,
        kid: "my-key-id",
    })

    const result = await decryptJwe(jwe, {
        key: privJwk,
        expectedAlg: "RSA-OAEP",
    })

    expect(result.protectedHeader.kid).toBe("my-key-id")
})

it("round-trips each named content-encryption algorithm", async () => {
    const cases = [
        { enc: Enc.A128GCM, bytes: 16 },
        { enc: Enc.A192GCM, bytes: 24 },
        { enc: Enc.A256GCM, bytes: 32 },
        { enc: Enc.A128CBC_HS256, bytes: 32 },
        { enc: Enc.A192CBC_HS384, bytes: 48 },
        { enc: Enc.A256CBC_HS512, bytes: 64 },
    ]

    for (const { enc, bytes } of cases) {
        const key = crypto.getRandomValues(new Uint8Array(bytes))
        const plaintext = `hello ${enc}`
        const compact = await encryptJwe(plaintext, {
            alg: "dir",
            enc,
            key,
        })
        const result = await decryptJwe(compact, {
            key,
            expectedAlg: "dir",
        })

        expect(result.plaintext).toBe(plaintext)
        expect(result.protectedHeader.enc).toBe(enc)
    }
})

it("accepts content encryption as a plain string", async () => {
    const enc: string = "A256GCM"
    const key = crypto.getRandomValues(new Uint8Array(32))
    const compact = await encryptJwe("plain-string-enc", {
        alg: "dir",
        enc,
        key,
    })
    const result = await decryptJwe(compact, {
        key,
        expectedAlg: "dir",
    })

    expect(result.plaintext).toBe("plain-string-enc")
})

it("rejects unsupported key formats", async () => {
    await expect(
        encryptJwe("plaintext", {
            alg: "RSA-OAEP",
            enc: "A256GCM",
            key: 42 as unknown as string,
        }),
    ).rejects.toThrow("Unsupported key format for JWE")
})

it("decrypts with RSA-OAEP when expectedAlg is omitted", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RSA-OAEP", {
        extractable: true,
        modulusLength: 2048,
    })
    const jwe = await encryptJwe("default alg", {
        alg: "RSA-OAEP",
        enc: "A256GCM",
        key: await exportSPKI(publicKey),
    })

    const result = await decryptJwe(jwe, { key: await exportPKCS8(privateKey) })

    expect(result.plaintext).toBe("default alg")
})

it("rejects a content-encryption expectation that does not match the header", async () => {
    const key = crypto.getRandomValues(new Uint8Array(32))
    const compact = await encryptJwe("pinned", { alg: "dir", enc: "A256GCM", key })

    await expect(decryptJwe(compact, { key, expectedEnc: "A128GCM" })).rejects.toBeInstanceOf(
        AlgorithmMismatchError,
    )
    await expect(decryptJwe(compact, { key, expectedEnc: "A256GCM" })).resolves.toMatchObject({
        plaintext: "pinned",
    })
})

it("rejects a key-management expectation that does not match the header", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RSA-OAEP", {
        extractable: true,
        modulusLength: 2048,
    })
    const compact = await encryptJwe("pinned-alg", {
        alg: "RSA-OAEP",
        enc: "A256GCM",
        key: await exportJWK(publicKey),
    })

    await expect(
        decryptJwe(compact, { key: await exportJWK(privateKey), expectedAlg: "RSA-OAEP-256" }),
    ).rejects.toBeInstanceOf(AlgorithmMismatchError)
})

it("refuses new RSA1_5 encryption and still decrypts an existing ciphertext", async () => {
    await expect(
        encryptJwe("new", { alg: "RSA1_5", enc: "A256GCM", key: { kty: "RSA" } }),
    ).rejects.toThrow("invalid algorithm")

    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
    const privateJwk = privateKey.export({ format: "jwk" })
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString()
    const cek = crypto.getRandomValues(new Uint8Array(32))
    const encryptedKey = publicEncrypt(
        { key: publicKey, padding: rsaConstants.RSA_PKCS1_PADDING },
        cek,
    )
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const header = Buffer.from(JSON.stringify({ alg: "RSA1_5", enc: "A256GCM" })).toString(
        "base64url",
    )
    const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"])
    const sealed = new Uint8Array(
        await crypto.subtle.encrypt(
            {
                name: "AES-GCM",
                iv,
                additionalData: new TextEncoder().encode(header),
                tagLength: 128,
            },
            aes,
            new TextEncoder().encode("legacy"),
        ),
    )
    const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url")
    const compact = [
        header,
        b64(encryptedKey),
        b64(iv),
        b64(sealed.slice(0, -16)),
        b64(sealed.slice(-16)),
    ].join(".")

    await expect(
        decryptJwe(compact, { key: privateJwk, expectedAlg: "RSA1_5" }),
    ).resolves.toMatchObject({ plaintext: "legacy" })
    await expect(decryptJwe(compact, { key: privateJwk })).resolves.toMatchObject({
        plaintext: "legacy",
    })
    await expect(decryptJwe(compact, { key: pem, expectedAlg: "RSA1_5" })).resolves.toMatchObject({
        plaintext: "legacy",
    })
    await expect(
        decryptJwe(compact, { key: new Uint8Array(32), expectedAlg: "RSA1_5" }),
    ).rejects.toThrow("Unsupported key format for JWE")

    const otherEnc = Buffer.from(JSON.stringify({ alg: "RSA1_5", enc: "A128CBC-HS256" })).toString(
        "base64url",
    )
    const missingEnc = Buffer.from(JSON.stringify({ alg: "RSA1_5" })).toString("base64url")
    await expect(
        decryptJwe(`${missingEnc}.aa.bb.cc.dd`, { key: privateJwk, expectedAlg: "RSA1_5" }),
    ).rejects.toThrow("invalid algorithm")
    await expect(
        decryptJwe(`${otherEnc}.aa.bb.cc.dd`, { key: privateJwk, expectedAlg: "RSA1_5" }),
    ).rejects.toThrow("invalid algorithm")
    await expect(
        decryptJwe(`${header}.aa`, { key: privateJwk, expectedAlg: "RSA1_5" }),
    ).rejects.toThrow("decryption failed")
    await expect(
        decryptJwe(`${header}.aa..cc.dd`, { key: privateJwk, expectedAlg: "RSA1_5" }),
    ).rejects.toThrow("decryption failed")

    const compactParts = compact.split(".")
    const tag = Buffer.from(compactParts[4], "base64url")
    tag[0] ^= 0xff
    compactParts[4] = tag.toString("base64url")
    const tampered = compactParts.join(".")
    await expect(decryptJwe(tampered, { key: privateJwk, expectedAlg: "RSA1_5" })).rejects.toThrow(
        "decryption failed",
    )
    await expect(decryptJwe("nope", { key: privateJwk })).rejects.toThrow()
})

it("rejects a protected header that cannot be read when an expectation is set", async () => {
    const key = crypto.getRandomValues(new Uint8Array(32))
    await expect(decryptJwe("", { key, expectedEnc: "A256GCM" })).rejects.toBeInstanceOf(
        MalformedTokenError,
    )
    await expect(
        decryptJwe("not-base64.a.b.c.d", { key, expectedAlg: "dir" }),
    ).rejects.toBeInstanceOf(MalformedTokenError)
    const encodedNull = Buffer.from("null").toString("base64url")
    await expect(
        decryptJwe(`${encodedNull}.a.b.c.d`, { key, expectedEnc: "A256GCM" }),
    ).rejects.toBeInstanceOf(MalformedTokenError)
})
