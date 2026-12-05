import { expect, it } from "vitest"
import { JwtAlgorithmsEnum as Algs } from "../../enums"
import { getKeyPair, signJwtWithPrivateKey } from "../jwt/jwt-sign"
import { verifyTokenWithPublicKey } from "./jwks"

const later = () => Math.floor(Date.now() / 1000) + 60

it("verifies a token that carries no kid", async () => {
    const pair = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.ES256,
        keySize: 256,
    })
    const token = await signJwtWithPrivateKey({ exp: later() }, Algs.ES256, pair.privateKey)
    await expect(verifyTokenWithPublicKey(token, pair.publicKey)).resolves.toMatchObject({
        payload: { exp: expect.any(Number) },
    })
})

it("verifies a kid token with a public key that omits kid", async () => {
    const pair = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.ES256,
        keySize: 256,
    })
    const token = await signJwtWithPrivateKey({ exp: later() }, Algs.ES256, pair.privateKey, {
        kid: pair.kid,
    })
    const withoutKid = { ...(pair.publicKey as unknown as Record<string, unknown>) }
    delete withoutKid.kid
    await expect(verifyTokenWithPublicKey(token, withoutKid)).resolves.toMatchObject({
        payload: { exp: expect.any(Number) },
    })
})

it("rejects a public key whose kid differs from the token", async () => {
    const pair = await getKeyPair({
        keyFormat: "jwk",
        algorithmIdentifier: Algs.ES256,
        keySize: 256,
    })
    const token = await signJwtWithPrivateKey({ exp: later() }, Algs.ES256, pair.privateKey, {
        kid: "header-kid",
    })
    await expect(
        verifyTokenWithPublicKey(token, {
            ...(pair.publicKey as unknown as Record<string, unknown>),
            kid: "other-kid",
        }),
    ).rejects.toThrow()
})
