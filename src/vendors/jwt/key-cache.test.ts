import { exportJWK, exportPKCS8, exportSPKI, generateKeyPair } from "jose"
import { expect, it } from "vitest"
import { cachedImportJwk, cachedImportPkcs8, cachedImportSpki, createLru } from "./key-cache"

it("drops the least recently used entry", () => {
    const lru = createLru<number>(2)
    expect(lru.get("missing")).toBeUndefined()
    lru.set("a", 1)
    lru.set("b", 2)
    expect(lru.get("a")).toBe(1)
    lru.set("a", 4)
    expect(lru.get("a")).toBe(4)
    lru.set("c", 3)
    expect(lru.get("b")).toBeUndefined()
    expect(lru.get("c")).toBe(3)
})

it("reuses imported keys for the same material", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256", { extractable: true })
    const publicJwk = await exportJWK(publicKey)
    const privateJwk = await exportJWK(privateKey)
    const pkcs8 = await exportPKCS8(privateKey)
    const spki = await exportSPKI(publicKey)

    expect(await cachedImportJwk(publicJwk, "ES256")).toBe(
        await cachedImportJwk(publicJwk, "ES256"),
    )
    expect(await cachedImportJwk(privateJwk, "ES256")).not.toBe(
        await cachedImportJwk(publicJwk, "ES256"),
    )
    expect(await cachedImportPkcs8(pkcs8, "ES256")).toBe(await cachedImportPkcs8(pkcs8, "ES256"))
    expect(await cachedImportSpki(spki, "ES256")).toBe(await cachedImportSpki(spki, "ES256"))
})
