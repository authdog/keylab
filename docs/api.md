# API Summary

This page is a short map of the most commonly used exports.

## Key generation

### `getKeyPair()`

Generate a key pair or symmetric key material.

Typical inputs:

- `algorithmIdentifier`
- `keyFormat`
- `keySize`

## Signing

### `signJwtWithPrivateKey()`

Sign a payload with a PEM string, JWK private key, or secret depending on the algorithm.

The fourth argument `{ kid }` writes that key id to the protected header and does not copy it into the payload. The fifth argument `{ keyId }` sets the same header field. When both are set to different values, signing fails. A `kid` the caller already placed on the payload stays there.

Newly signed tokens include protected-header `typ` of `JWT`. Verification does not require that field. Tokens that already verify, including tokens with no type header and tokens that carry the older `type` field, still verify.

Useful for:

- HS-based shared-secret tokens
- RSA and EC signing
- EdDSA and portable curve signing

### `createSignedJwt()`

High-level helper that builds standard JWT claims (`iss`, `aud`, `sub`, `scp`, `nbf`, `jti`, `nonce`, `azp`) and signs with `signJwtWithPrivateKey`.

```ts
const token = await createSignedJwt(
  { custom: "data" },
  {
    algorithm: Algs.HS256,
    claims: {
      iss: "https://issuer.example",
      aud: ["web-app"],
      scp: "profile:read",
      sub: "user-123",
      nbf: Math.floor(Date.now() / 1000),
      jti: "unique-id",
      nonce: "abc123",
      azp: "client-id",
    },
    signinOptions: { secret: "my-secret", sessionDuration: 60 },
  },
)
```

## Verification

### `checkTokenValidness()`

High-level verification helper that supports:

- shared-secret validation
- adhoc in-memory public keys
- remote JWKS endpoints, cached through `JwksCache`
- scope checks with `requiredScopes`

Every algorithm goes through the same checks after its signature verifies: `exp`, `nbf`, `requiredIssuer`, `requiredAudiences`, and `requiredScopes`. A token whose `scp` claim (an array, or a space- or comma-separated string) or OAuth `scope` claim lacks a required scope raises `InsufficientScopeError`. A token with no scope claim at all fails the check too.

`requiredIssuer` must equal the payload `iss`. `requiredAudiences` accepts the token when its `aud` (a string or an array) shares at least one listed value. Omit either option to skip that check. Issuer, audience, and scope checks belong on this function and on `verifyTokenWithPublicKey`, which also check the signature.

`clockTolerance` is a whole number of seconds (default `0`) added around `exp` and `nbf`. A negative or fractional value fails before verification. With the default, an expiry at or before the current second fails, and a not-before after the current second fails on every algorithm, including shared-secret tokens.

A protected header that lists a critical extension is rejected. The library implements none. An empty list is not a rejection. A value that is not a list of strings is a malformed token.

Key-management names (`RSA1_5`, `dir`, `A128KW`, `A192KW`, `A256KW`, `A128GCMKW`, `A192GCMKW`, `A256GCMKW`, `PBES2-HS256+A128KW`, `PBES2-HS384+A192KW`, `PBES2-HS512+A256KW`) and content-encryption names are not signature algorithms. Verifying a token that uses one fails with the invalid-algorithm error.

```ts
await checkTokenValidness(token, {
  jwksUri: "https://issuer.example/.well-known/jwks.json",
  requiredIssuer: "https://issuer.example",
  requiredAudiences: ["web-app"],
  requiredScopes: ["orders:read"],
})
```

Shared-secret tokens resolve `true` when valid and `false` for a wrong secret. An expired token, a not-yet-valid token, a wrong issuer or audience, or missing scopes raise an error, as on every other path.

`verifySsl`, `domainUri`, and `jwksLocalSet` are deprecated and have no effect. `fetch` cannot turn off TLS verification portably. Pass `jwksUri` for a remote key set and `adhoc` for an in-memory key.

## Parsing helpers

### `parseJwt()`

Decode JWT headers, payload, or signature sections. Raises `MalformedTokenError` for input that is not a JWT.

## JWKS helpers

### `verifyTokenWithPublicKey()`

Verify a token with a PEM key, JWK, or JWKS source. Accepts `requiredIssuer`, `requiredAudiences`, and `requiredScopes`, and enforces them for every algorithm, including ES256K, Ed448, and ML-DSA. Pass `jwksCache` to use your own `JwksCache` for `jwksUri` lookups.

### `pemToJwk()`

Convert a PEM public key into a JWK representation.

### `makePublicKey()`

Strip private fields from a JWK (`d`, `p`, `q`, `dp`, `dq`, `qi`, `priv`, and the symmetric secret `k`). RSA results keep `n` and `e`. Elliptic-curve results keep `crv`, `x`, and `y`. Octet key pairs keep `crv` and `x`. Post-quantum results keep `pub`. The result can verify or encrypt for those key types. A symmetric secret is not returned.

## Token expiration utilities

### `isTokenExpired(token)`

Returns `true` if the token's `exp` claim is in the past or missing.

```ts
import { isTokenExpired } from "keylab"

if (isTokenExpired(token)) {
  // refresh or redirect
}
```

### `getTimeToExpiry(token)`

Returns the number of seconds until the token expires. Returns `0` if already expired, `-1` if no `exp` claim.

```ts
import { getTimeToExpiry } from "keylab"

const ttl = getTimeToExpiry(token)
if (ttl < 60) {
  // proactively refresh
}
```

## JWKS Cache

### `JwksCache`

JWKS cache with configurable TTL, retry with exponential backoff, request deduplication, and key rotation detection. Verification by `jwksUri` goes through a shared default cache, so repeated verifications fetch the key set once per TTL. When a token names a `kid` the cached set lacks, the set is refetched once, at most every `minRefreshIntervalMs`.

```ts
import { JwksCache } from "keylab"

const cache = new JwksCache({
  ttlMs: 600_000,               // 10 minutes (default)
  maxRetries: 3,                // fetch attempts; 4xx other than 408/429 are not retried (default)
  timeoutMs: 5_000,             // request timeout (default)
  minRefreshIntervalMs: 30_000, // cooldown for unknown-kid refetches (default)
  onKeyRotation: (oldKids, newKids) => {
    console.log("Keys rotated", { oldKids, newKids })
  },
})

const keys = await cache.getKeys("https://issuer.example/.well-known/jwks.json")
```

Pass a cache to verification with `jwksCache`. `checkTokenValidness`, `verifyTokenWithPublicKey`, `createJwtMiddleware`, and `createJwtHandler` all accept it.

### Cache storage adapters

By default a `JwksCache` keeps entries in memory. To share key sets across processes or Worker isolates, pass a `store` that implements `IJwksCacheStore`. Each method may be synchronous or return a promise.

```ts
import { createJwtHandler, JwksCache, type IJwksCacheStore } from "keylab"

// Cloudflare Workers KV
const kvStore = (kv: KVNamespace): IJwksCacheStore => ({
  get: (key) => kv.get(key, "json"),
  set: (key, entry, ttlMs) =>
    kv.put(key, JSON.stringify(entry), { expirationTtl: Math.max(60, Math.ceil(ttlMs / 1000)) }),
  delete: (key) => kv.delete(key),
})

const handler = createJwtHandler({
  jwksUri: "https://issuer.example/.well-known/jwks.json",
  jwksCache: new JwksCache({ store: kvStore(env.JWKS_KV), keyPrefix: "jwks:" }),
})
```

Entries are plain JSON (`{ keys, kids, fetchedAt }`). `JwksCache` checks `fetchedAt` against its own TTL, so a store does not have to expire entries itself. If the store throws, the cache fetches the key set instead of failing verification. `keyPrefix` (default `"keylab:jwks:"`) namespaces the keys in a shared store. `MemoryJwksCacheStore` is the default store.

### `createJwksCache(options?)`

Factory function to create a new `JwksCache` instance.

### `clearJwksCache()`

Clear the default JWKS cache that `jwksUri` verification uses.

## JWE (JSON Web Encryption)

### `encryptJwe(plaintext, options)`

Encrypt plaintext into a JWE compact serialization string.

```ts
import { encryptJwe } from "keylab"

const jwe = await encryptJwe("sensitive data", {
  alg: "RSA-OAEP",
  enc: "A256GCM",
  key: publicKeyJwk,
  kid: "my-key-id",
})
```

### `decryptJwe(compact, options)`

Decrypt a JWE compact serialization string back to plaintext.

```ts
import { decryptJwe } from "keylab"

const { plaintext, protectedHeader } = await decryptJwe(jwe, {
  key: privateKeyJwk,
  expectedAlg: "RSA-OAEP",
  expectedEnc: "A256GCM",
})
```

When `expectedAlg` or `expectedEnc` is set, it must match the protected header or decryption fails with `AlgorithmMismatchError` and no plaintext is returned. Omitting either option adds no new requirement.

Supported algorithm families:

- **RSA**: RSA-OAEP, RSA-OAEP-256. `RSA1_5` is deprecated for new encryption: `encryptJwe` refuses it. AES-GCM ciphertext that was already produced with `RSA1_5` still decrypts on runtimes that can load `node:crypto` (Node and Bun).
- **ECDH**: ECDH-ES, ECDH-ES+A128KW, ECDH-ES+A192KW, ECDH-ES+A256KW
- **Symmetric**: dir, A128KW, A192KW, A256KW, A128GCMKW, A192GCMKW, A256GCMKW
- **Password**: PBES2-HS256+A128KW, PBES2-HS384+A192KW, PBES2-HS512+A256KW

Content encryption (`enc`) names:

- `A128GCM`, `A192GCM`, `A256GCM`
- `A128CBC-HS256`, `A192CBC-HS384`, `A256CBC-HS512`

These names are exported as `JweContentEncryption`. `enc` still accepts any string the library already accepted.

## Middleware

### `createJwtMiddleware(options)`

Express-compatible `(req, res, next)` middleware. Sets `req.auth` on success. It forwards `requiredIssuer`, `requiredAudiences`, `requiredScopes`, and `clockTolerance`. Without `onError`, it responds 403 when `requiredScopes` are missing and 401 for any other failure, including issuer and audience.

```ts
import { createJwtMiddleware } from "keylab"

app.use(createJwtMiddleware({
  secret: "my-secret",
}))

app.get("/protected", (req, res) => {
  res.json({ user: req.auth })
})
```

### `createJwtHandler(options)`

Generic async handler for Workers, Bun, and Deno. Accepts a `Request`-like object with `headers` and the same verification options as `checkTokenValidness`, including issuer, audience, and `clockTolerance`.

```ts
import { createJwtHandler } from "keylab"

const handler = createJwtHandler({
  jwksUri: "https://issuer.example/.well-known/jwks.json",
})

const result = await handler(request)
if (result.success) {
  // result.auth contains the verified payload
}
```

## Error classes

The classes in this table extend `JsonWebTokenError` (which extends `Error`):

| Class | `code` | Use case |
|---|---|---|
| `TokenExpiredError` | 401 | Token `exp` is in the past. Has `expiredAt: Date` |
| `InsufficientScopeError` | 403 | Token lacks a scope from `requiredScopes`. Has `requiredScopes` |
| `InvalidSignatureError` | 401 | Signature verification failed |
| `AlgorithmMismatchError` | 401 | Algorithm in header doesn't match expected |
| `MalformedTokenError` | 401 | Token structure is invalid |
| `JwksEndpointError` | 502 | JWKS endpoint returned non-200. Has `statusCode` |

These classes are raised for every algorithm. When one wraps an error from `jose`, the original stays on `cause`. Other claim failures (`nbf`, `iss`, `aud`) raise `JsonWebTokenError`.

```ts
import { TokenExpiredError, InvalidSignatureError } from "keylab"

try {
  await checkTokenValidness(token, { secret })
} catch (err) {
  if (err instanceof TokenExpiredError) {
    console.log("Expired at:", err.expiredAt)
  }
}
```
