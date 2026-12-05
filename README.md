# keylab

[![CI](https://github.com/authdog/keylab/actions/workflows/ci.yml/badge.svg)](https://github.com/authdog/keylab/actions/workflows/ci.yml)
[![CodeQL](https://github.com/authdog/keylab/actions/workflows/codeql.yml/badge.svg)](https://github.com/authdog/keylab/actions/workflows/codeql.yml)
[![Coverage](badges/coverage.svg)](https://github.com/authdog/keylab/actions/workflows/ci.yml)
[![npm version](https://badge.fury.io/js/keylab.svg)](https://www.npmjs.com/package/keylab)
[![code style: biome](https://img.shields.io/badge/code_style-biome-60a5fa.svg?style=flat-square)](https://biomejs.dev/)

<p align="center">
  Create, sign, verify, and inspect JSON Web Tokens with PEM, JWK, and JWKS support.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#usage">Usage</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="#benchmark">Benchmark</a>
</p>

keylab signs and verifies JSON Web Tokens, and encrypts or decrypts JWE compact serialization. A call takes claims, an algorithm, and a PEM string, a JWK, or a shared secret. Verification takes that token plus a secret, an in-memory public key, or a JWKS URI. The same package loads in Node.js, Cloudflare Workers, browsers, and Bun.

Standard algorithms go through `nosecrypto` on Node.js, Bun, browsers, and Cloudflare Workers. Node and Bun keep a `KeyObject`. Browsers and Workers use Web Crypto, including a Worker with Node.js compatibility enabled. Loading the package does not load `node:crypto`. `ES256K`, `Ed448`, and `X448` use a portable implementation when the runtime cannot import the curve. `ML-DSA-44`, `ML-DSA-65`, and `ML-DSA-87` sign and verify as JWK (`kty` `AKP`) only. Prefer JWK for cross-runtime use. PEM for `ES256K`, `Ed448`, and `X448` still needs Node.js.

## Install

**Node.js**, **Bun**, or Yarn.

```bash
bun add keylab
```

```bash
npm install keylab
```

```bash
yarn add keylab
```

## Quick start

```ts
import {
  getKeyPair,
  signJwtWithPrivateKey,
  checkTokenValidness,
  JwtAlgorithmsEnum as Algs,
} from "keylab"

const keyPair = await getKeyPair({
  keyFormat: "jwk",
  algorithmIdentifier: Algs.ES256,
  keySize: 2048,
})

const token = await signJwtWithPrivateKey(
  { sub: "user-123", iss: "https://issuer.example" },
  Algs.ES256,
  keyPair.privateKey,
  { kid: keyPair.kid },
)

const verified = await checkTokenValidness(token, {
  adhoc: [keyPair.publicKey],
})
```

`getKeyPair` defaults `keyFormat` to `"jwk"`. `signJwtWithPrivateKey` writes `kid` into the protected header. For this public-key token, `verified` is `{ payload, protectedHeader }`. A shared-secret token resolves `true` when the secret matches and `false` when it does not.

## Usage

| Name | What it does |
| --- | --- |
| `getKeyPair` | Generate a key pair or symmetric key as JWK or PEM |
| `signJwtWithPrivateKey` | Sign a payload with a PEM key, a JWK, or a secret |
| `createSignedJwt` | Fill standard claims (`iss`, `aud`, `sub`, `scp`, `nbf`, `jti`, `nonce`, `azp`) and sign them |
| `checkTokenValidness` | Verify with a secret, an in-memory key, or a JWKS URI |
| `verifyTokenWithPublicKey` | Verify a PEM key, JWK, or JWKS source, including issuer, audience, and scopes |
| `parseJwt` | Decode the header, payload, or signature. Raises `MalformedTokenError` when the input is not a JWT |
| `encryptJwe` / `decryptJwe` | Write and read JWE compact serialization |
| `JwksCache` | Cache a JWKS document, with TTL, retry, and an optional store |
| `createJwtMiddleware` | Express `(req, res, next)`. Sets `req.auth` on success |
| `createJwtHandler` | Async handler for Workers, Bun, and Deno. Accepts a `Request`-like object with `headers` |
| `isTokenExpired` / `getTimeToExpiry` | Read `exp` without verifying the signature |

```text
checkTokenValidness(token, { secret | adhoc | jwksUri | publicKey, requiredScopes?, jwksCache? })
```

Claim checks run only after the signature verifies. Every algorithm then checks `exp`, `nbf`, and `requiredScopes`. `scp` may be an array or a space- or comma-separated string. The OAuth `scope` claim is accepted too. A token with no scope claim fails a scope check.

`createJwtMiddleware` responds 403 when `requiredScopes` are missing and 401 for any other failure, unless `onError` is set. `createJwtHandler` returns `{ success, auth?, error? }` and does not write a response.

Rejected verification raises `TokenExpiredError` (401), `InvalidSignatureError` (401), `AlgorithmMismatchError` (401), `MalformedTokenError` (401), `InsufficientScopeError` (403), or `JwksEndpointError` (502). Other claim failures (`nbf`, `iss`, `aud`) raise `JsonWebTokenError`. When one of these wraps a JOSE error, the original stays on `cause`.

`verifySsl` is deprecated and has no effect: `fetch` cannot turn off TLS verification portably.

API: [`docs/api.md`](docs/api.md). Runtimes: [`docs/runtime-compatibility.md`](docs/runtime-compatibility.md). Portable curves and ML-DSA: [`docs/portable-algorithms.md`](docs/portable-algorithms.md). Migration from `jsonwebtoken`: [`docs/migration.md`](docs/migration.md).

### Configuration

`JwksCache` options. Verification by `jwksUri` uses a shared default cache. Pass `jwksCache` to `checkTokenValidness`, `verifyTokenWithPublicKey`, `createJwtMiddleware`, or `createJwtHandler` to replace it.

| Field | Default | Purpose |
| --- | --- | --- |
| `ttlMs` | 600,000 | How long a fetched key set is reused |
| `maxRetries` | 3 | Fetch attempts. 4xx other than 408 and 429 are not retried |
| `timeoutMs` | 5,000 | Abort a JWKS request after this long |
| `minRefreshIntervalMs` | 30,000 | Cooldown before an unknown `kid` triggers another fetch |
| `keyPrefix` | `keylab:jwks:` | Namespace when the store is shared |
| `store` | in-memory | `IJwksCacheStore`. Workers KV or Redis implement `get`, `set`, and `delete` |
| `onKeyRotation` | none | Called with the previous and next `kid` lists |

Entries are plain JSON (`{ keys, kids, fetchedAt }`). The cache checks `fetchedAt` against its own TTL, so a store does not have to expire entries itself. If the store throws, the cache fetches the key set instead of failing verification. `MemoryJwksCacheStore` is the default store. `clearJwksCache()` drops the shared default cache.

## Build from source

**Bun** 1.2.11, the `packageManager` in `package.json`.

```bash
bun install --frozen-lockfile
bun run test
bun run lint
bun run build
```

| Recipe | Description |
| --- | --- |
| `bun run test` | Unit tests |
| `bun run test-with-coverage` | Tests and the coverage report |
| `bun run coverage:badge` | Rewrite `badges/coverage.svg` |
| `bun run lint` | Biome check |
| `bun run format` | Biome format |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run build` | Browser ESM, CJS, and declaration files in `dist/` |
| `bun run benchmark` | Sign and verify compared with `jose`, `jsonwebtoken`, and `fast-jwt` |

## Benchmark

`bun run benchmark` times HS256, RS256, and ES256 sign and verify. An optional argument is the measurement window in milliseconds (`bun run benchmark 400`). Each library is called the way its own documentation says to reuse a key: keylab takes a secret or JWK on every call, `jose` uses a CryptoKey prepared once, `jsonwebtoken` takes a secret or PEM string, and `fast-jwt` uses a signer and verifier created once. keylab is loaded from `src/`. The run is single-threaded, and the numbers depend on the machine.

Mean time per call on darwin arm64, Bun 1.2.11, 400 ms window. Lower is faster.

| Operation | keylab | jose | jsonwebtoken | fast-jwt |
| --- | ---: | ---: | ---: | ---: |
| HS256 sign | 0.0026 ms | 0.0149 ms | 0.0040 ms | 0.0014 ms |
| HS256 verify | 0.0059 ms | 0.0140 ms | 0.0058 ms | 0.0017 ms |
| RS256 sign | 0.386 ms | 0.401 ms | 0.570 ms | 0.360 ms |
| RS256 verify | 0.0291 ms | 0.0217 ms | 0.0167 ms | 0.0108 ms |
| ES256 sign | 0.0277 ms | 0.0267 ms | 0.0236 ms | 0.0131 ms |
| ES256 verify | 0.0515 ms | 0.0501 ms | 0.0330 ms | 0.0289 ms |

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately. See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE).
