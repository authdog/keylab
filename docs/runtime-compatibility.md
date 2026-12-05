# Runtime Compatibility

`keylab` is designed to work in:

- Node.js
- Cloudflare Workers
- modern browsers
- Bun

## Standard algorithms

Standard JOSE flows use `nosecrypto`. On Node.js and Bun that is `node:crypto` and a `KeyObject`, loaded when the operation runs, so importing keylab does not pull in Node-only crypto. Browsers and Cloudflare Workers use the same package through Web Crypto. A Worker with Node.js compatibility enabled stays on Web Crypto too. `jose` remains for ML-DSA when the runtime can import an AKP key.

Common supported signing algorithms include:

- `HS256`, `HS384`, `HS512`
- `RS256`, `RS384`, `RS512`
- `PS256`, `PS384`, `PS512`
- `ES256`, `ES384`, `ES512`
- `EdDSA`

## Portable algorithms

Recent `jose` versions do not directly cover every algorithm that older integrations may still need. `keylab` adds a portable layer for:

- `ES256K`
- `Ed448`
- `X448`

## Post-quantum signatures

`ML-DSA-44`, `ML-DSA-65`, and `ML-DSA-87` sign and verify through the same key, sign, and verify jobs. Use JWK (`kty` `AKP`). PEM is not available for these algorithms. A runtime without native ML-DSA still completes the JWK flow through the portable layer.

## Practical guidance

- Prefer `jwk` keys for cross-runtime use.
- Prefer `pem` only when you specifically need PEM interoperability.
- In Workers and browsers, portable algorithms should use JWK input and output.
- In Node.js, PEM remains available for more compatibility-heavy flows.

## Fallback behavior

When runtime crypto support is incomplete, `keylab` can fall back to Node.js crypto for selected operations. This is mainly useful for local tooling and server-side environments rather than browser-style runtimes.
