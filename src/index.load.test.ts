import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "vitest"
import { getKeyPair } from "./index"

const hookSource = `
export async function resolve(specifier, context, nextResolve) {
    if (
        specifier === "node:crypto" ||
        specifier === "crypto"
    ) {
        throw new Error(specifier + " loaded from " + (context.parentURL ?? "unknown"))
    }
    return nextResolve(specifier, context)
}
`

const browserProbe = `
delete process.versions.node
const {
    checkTokenValidness,
    decryptJwe,
    encryptJwe,
    getKeyPair,
    JwtAlgorithmsEnum,
    signJwtWithPrivateKey,
} = await import("./browser-probe.mjs")

const exp = Math.floor(Date.now() / 1000) + 60
const hmac = await signJwtWithPrivateKey({ sub: "browser-hmac", exp }, JwtAlgorithmsEnum.HS256, "browser-secret")
if ((await checkTokenValidness(hmac, { secret: "browser-secret" })) !== true) {
    throw new Error("HS256 browser round trip failed")
}

const pair = await getKeyPair({
    keyFormat: "jwk",
    algorithmIdentifier: JwtAlgorithmsEnum.ES256,
})
const token = await signJwtWithPrivateKey(
    { sub: "browser-es256", exp },
    JwtAlgorithmsEnum.ES256,
    pair.privateKey,
    { kid: pair.kid },
)
const verified = await checkTokenValidness(token, { adhoc: [pair.publicKey] })
if (!verified || verified === true || verified.payload.sub !== "browser-es256") {
    throw new Error("ES256 browser round trip failed")
}

const secret = crypto.getRandomValues(new Uint8Array(32))
const compact = await encryptJwe("browser-jwe", { alg: "dir", enc: "A256GCM", key: secret })
const decrypted = await decryptJwe(compact, { key: secret })
if (decrypted.plaintext !== "browser-jwe") {
    throw new Error("JWE browser round trip failed")
}
console.log("browser runtime ok")
`

it("does not load node:crypto when src/index.ts is imported", () => {
    expect(getKeyPair).toBeTypeOf("function")

    const dir = mkdtempSync(join(tmpdir(), "keylab-load-"))
    const hookPath = join(dir, "hook.mjs")
    const entryPath = join(process.cwd(), "dist", "load-probe.mjs")
    writeFileSync(hookPath, hookSource)

    const build = spawnSync(
        "bun",
        [
            "build",
            "src/index.ts",
            "--outfile",
            entryPath,
            "--format",
            "esm",
            "--packages",
            "external",
        ],
        { encoding: "utf8" },
    )
    expect(build.status, build.stderr).toBe(0)

    const run = spawnSync("node", ["--import", hookPath, entryPath], {
        encoding: "utf8",
        cwd: process.cwd(),
    })

    rmSync(entryPath, { force: true })
    rmSync(dir, { recursive: true, force: true })

    expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0)
})

it("signs and verifies in a browser build without node crypto", () => {
    const dir = mkdtempSync(join(tmpdir(), "keylab-browser-"))
    const hookPath = join(dir, "hook.mjs")
    const bundlePath = join(process.cwd(), "dist", "browser-probe.mjs")
    const runnerPath = join(process.cwd(), "dist", "browser-probe-run.mjs")
    writeFileSync(hookPath, hookSource)
    writeFileSync(runnerPath, browserProbe)

    const build = spawnSync(
        "bun",
        [
            "build",
            "src/index.ts",
            "--outfile",
            bundlePath,
            "--target",
            "browser",
            "--format",
            "esm",
            "--packages",
            "external",
        ],
        { encoding: "utf8" },
    )
    expect(build.status, build.stderr).toBe(0)

    const bundle = readFileSync(bundlePath, "utf8")
    expect(bundle.includes("nosecrypto")).toBe(true)

    const run = spawnSync("node", ["--import", hookPath, runnerPath], {
        encoding: "utf8",
        cwd: process.cwd(),
    })

    rmSync(bundlePath, { force: true })
    rmSync(runnerPath, { force: true })
    rmSync(dir, { recursive: true, force: true })

    expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0)
    expect(run.stdout).toContain("browser runtime ok")
})
