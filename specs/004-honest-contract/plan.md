# Implementation Plan: Honest published contract

**Branch**: `004-honest-contract` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-honest-contract/spec.md`

**Note**: All ten waves are implemented. Each wave stayed green before the next one started.

## Summary

Ten waves make the published manual true and close the unsafe
acceptances that manual still allows. Issuer and audience, the
documented key id, and unknown critical extensions ship first. Option
honesty, signature-versus-encryption names, and the `RSA1_5` encrypt
refusal follow. Clock tolerance, the endpoint error family, the export
list, and the JWT type header are last because they do not close a
silent accept.

Each wave keeps the current getting-started examples working and links
to `docs/` instead of copying it. Names stay. The shared-secret success
and failure results stay `true` and `false`.

## Technical Context

**Language/Version**: TypeScript 7, ESM and CJS from `src/index.ts`

**Primary Dependencies**: `jose` 6.2.3, `@noble/curves` 2.x, `@noble/post-quantum` (all unchanged)

**Storage**: N/A

**Testing**: `bun run test` / `bun run test-with-coverage` (Vitest, 100% thresholds). `bun run lint` and `bun run typecheck` stay required.

**Target Platform**: Node.js, Cloudflare Workers, browsers, and Bun, as described in [docs/runtime-compatibility.md](../../docs/runtime-compatibility.md)

**Project Type**: Library

**Performance Goals**: No new work at import time. No new dependency.

**Constraints**: Current major stays compatible. No copied product manual. No weaker cryptography. `node:crypto` stays a dynamic import. Getting-started examples stay source-compatible.

**Scale/Scope**: Ten waves over `src/vendors/jwt/`, `src/vendors/jwks/`, `src/vendors/jwe/`, `src/vendors/middleware/`, `src/errors/`, `src/index.ts`, and the matching `docs/` pages.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **Portable library**: Pass. No new import-time work. Critical-extension and claim checks are pure reads of the token. `node:crypto` stays lazy.
- **Published contract**: Pass, with the versioning notes in the wave table. No renames. `domainUri`, `jwksLocalSet`, and `RSA1_5` stay accepted as names. Ignored security options start failing closed. The release note for each caller-visible wave is the versioning note this gate requires.
- **Tests gate every wave**: Pass. Each wave adds the checks in [quickstart.md](./quickstart.md) and leaves the current suite green, including 100% coverage.
- **One manual**: Pass. This plan links to `docs/` and [SECURITY.md](../../SECURITY.md). Caller-visible waves edit the matching page under `docs/` in the same change.
- **Security stays conservative**: Pass. Waves reject unknown critical extensions, stop treating encryption names as signatures, and refuse new `RSA1_5` ciphertext. They do not add `none`, skip verification, or log key material. Report the issuer/audience gap per [SECURITY.md](../../SECURITY.md) if a release has already shipped the getting-started example that passes those options.

Post-design re-check: pass. Claim checks have one implementation (`assertClaims`). Critical extensions are rejected before the signature verifier runs, so `jose` cannot remap that failure onto `MalformedTokenError`. Complexity Tracking records why ten waves share one spec.

## Project Structure

### Documentation (this feature)

```text
specs/004-honest-contract/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── compatibility.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks output, not created here
```

### Source Code (repository root)

```text
src/
├── index.ts                 # wave 9 re-exports makePublicKey
├── errors/jwks-endpoint.ts  # wave 8
└── vendors/
    ├── jwt/
    │   ├── claims.ts        # waves 1 and 7
    │   ├── jwt-verify.ts    # waves 1, 3, 5, 7
    │   ├── jwt-sign.ts      # waves 2 and 10
    │   ├── jwt-types.ts     # waves 1, 4, 7
    │   ├── portable-algorithms.ts  # wave 10 header
    │   └── portable-ml-dsa.ts      # inherits the header from jwt-sign
    ├── jwks/
    │   ├── jwks.ts          # waves 3, 7, 9
    │   └── jwks-types.ts    # wave 4 deprecations
    ├── jwe/jwe.ts           # waves 4 and 6
    └── middleware/middleware.ts  # waves 1 and 7
docs/api.md                  # every caller-visible wave
docs/getting-started.md      # examples stay; no edits required
```

**Structure Decision**: Single library. Waves edit the tree above. Product
pages stay in `docs/`. Planning stays in this directory.

## Waves

| Wave | Main files | Caller-visible | Release |
| --- | --- | --- | --- |
| 1 Issuer and audience | `jwt-types.ts`, `jwt-verify.ts`, `claims.ts`, `middleware.ts`, `docs/api.md` | Yes: options the example already passes start rejecting | Patch (security fix) |
| 2 Header key id | `jwt-sign.ts`, `docs/api.md` | Yes: new tokens from the documented call | Minor |
| 3 Critical extensions | `jwt-verify.ts`, `jwks.ts`, `docs/api.md` | Yes: tokens that declare `crit` start failing | Patch (security fix) |
| 4 Option honesty | `jwe.ts`, `jwt-types.ts`, `jwks-types.ts`, `docs/api.md` | Yes: `expectedAlg` / `expectedEnc` mismatches fail | Minor |
| 5 Encryption names | `jwt-verify.ts`, `docs/api.md` | Yes: those names no longer verify as signatures | Patch (security fix) |
| 6 RSA1_5 encrypt | `jwe.ts`, `enums.ts`, `docs/api.md` | Yes: new encryption fails; decrypt stays | Patch (security fix) |
| 7 Clock tolerance | `claims.ts`, `jwt-types.ts`, `jwt-verify.ts`, `jwks.ts`, `jwks-types.ts`, `middleware.ts`, `docs/api.md` | Yes: new option; shared-secret not-before throws | Minor |
| 8 Endpoint error family | `errors/jwks-endpoint.ts`, `docs/api.md` | Yes: `instanceof JsonWebTokenError` starts matching | Minor |
| 9 Export list | `jwks.ts`, `index.ts`, `docs/api.md` | Yes: `makePublicKey` becomes public | Minor |
| 10 JWT type header | `jwt-sign.ts`, `portable-algorithms.ts`, `docs/api.md` | Yes: new tokens' protected header | Minor |

### Wave 1: Issuer and audience

- Add `requiredIssuer` and `requiredAudiences` to `IcheckTokenValidnessCredentials`.
- After a shared-secret signature succeeds, call `assertClaims` with those options and the scopes. Do not pass issuer or audience into `jwtVerify`. A bad signature still returns `null`, and `checkTokenValidness` still resolves `false`.
- Forward both options from `checkTokenValidness` into `verifyTokenWithPublicKey`. That job already calls `assertClaims`.
- Stop passing issuer and audience into `jwtVerify` inside `verifySignature`, so `jose` does not apply a second audience rule. Time checks inside `jose` stay until wave 7 aligns the tolerance.
- `createJwtMiddleware` and `createJwtHandler` forward both fields. Issuer and audience failures stay on the existing 401 path. Scope failures stay 403.
- [docs/api.md](../../docs/api.md) names the two options on `checkTokenValidness` and on both adapters. [docs/getting-started.md](../../docs/getting-started.md) already passes them. Do not edit those examples.

### Wave 2: Header key id

- In `signJwtWithPrivateKey`, set `protectedHeaders.kid` from the fourth-argument `kid` or the fifth-argument `keyId`.
- If both are set and differ, throw `JsonWebTokenError` and return no token. If they match, set the header once.
- Stop spreading the fourth argument into the payload. A `kid` the caller put on the payload object stays there.
- The three sign branches already share this function, so shared-secret, portable, and post-quantum tokens pick up the header together.
- [docs/api.md](../../docs/api.md) states that the documented `{ kid }` argument is the protected header.

### Wave 3: Critical extensions

- Add one header check, used by `checkTokenValidness`, `verifyHSTokenWithSecretString`, and `verifyTokenWithPublicKey`, and run it before signature verification.
- Absent `crit` succeeds. An empty array succeeds. Any other non-empty list of strings throws `JsonWebTokenError`. Anything else throws `MalformedTokenError`.
- The library gains no supported critical extension in this wave.
- [docs/api.md](../../docs/api.md) states that a critical extension is rejected.

### Wave 4: Option honesty

- In `decryptJwe`, when `expectedAlg` or `expectedEnc` is set, compare it to the protected header before returning plaintext. A mismatch throws `AlgorithmMismatchError`.
- When `expectedAlg` is omitted, key import keeps today's default. Do not start requiring either option.
- Mark `domainUri` and `jwksLocalSet` `@deprecated` on `IcheckTokenValidnessCredentials` and `IJwksClient`, with the same wording style as `verifySsl`. Leave them unread.
- [docs/api.md](../../docs/api.md) documents the two expectations and the two deprecations.

### Wave 5: Encryption names

- Remove `RSA1_5`, `dir`, the AES key-wrap names, the AES-GCM key-wrap names, and the three PBES2 names from the signature `switch` in `checkTokenValidness`. They fall through to the existing invalid-algorithm error.
- Do not remove those names from key generation or from JWE.
- Add a check that a content-encryption name used as a signature algorithm hits the same error. Those names are already outside the switch. The test is what keeps them there.
- [docs/api.md](../../docs/api.md) states that those names are encryption names, not signature names.

### Wave 6: RSA1_5 encrypt

- At the start of `encryptJwe`, reject `alg: "RSA1_5"` with the existing invalid-algorithm error. Do not build a ciphertext.
- `decryptJwe` still accepts it. The regression ciphertext is built with `jose` directly, not through `encryptJwe`.
- Keep `JwtAlgorithmsEnum.RSA1_5`. Mark the member deprecated.
- [docs/api.md](../../docs/api.md) marks new `RSA1_5` encryption deprecated and says existing ciphertext still decrypts.

### Wave 7: Clock tolerance

- Add `clockTolerance?: number` to the verify credentials and to `IVerifyRSATokenCredentials`. Forward it through both adapters and into `verifyTokenWithPublicKey`.
- Reject a value that is not an integer greater than or equal to zero with `JsonWebTokenError` before any cryptographic work. `-0` counts as zero.
- `assertClaims` takes the tolerance. Expiry fails when `exp <= now - tolerance`. Not-before fails when `nbf > now + tolerance`. Zero matches today's comparisons.
- Pass the same number to `jwtVerify` as `clockTolerance` on every `jose` call, so a token inside the window is not rejected before `assertClaims`.
- In `verifyHSTokenWithSecretString`, map a `jose` not-before failure to `JsonWebTokenError` instead of `null`. Expiry stays `TokenExpiredError`. A bad signature stays `null`.
- [docs/api.md](../../docs/api.md) documents the option, the default, and the shared-secret not-before change.

### Wave 8: Endpoint error family

- `JwksEndpointError` extends `JsonWebTokenError`, following `InsufficientScopeError`. `code` and `statusCode` stay 502. `name` stays `JwksEndpointError`.
- `toVerificationError` still returns an existing `JwksEndpointError` unchanged.
- `UnauthorizedError` and `EnvironmentError` stay direct `Error` subclasses.
- [docs/api.md](../../docs/api.md) says the classes in the error table extend `JsonWebTokenError`. It stops saying that every error class does.

### Wave 9: Export list

- Change `makePublicKey` so the result can verify or encrypt for the key types `getKeyPair` already returns.
  - Keep `kty`, `kid`, `use`, `alg`, and present certificate fields (`x5c`, `x5t`, `x5tS256`, `x5u`).
  - RSA also keeps `n` and `e`. Elliptic curves also keep `crv`, `x`, and `y`. Octet key pairs also keep `crv` and `x`. Post-quantum keys also keep `pub`.
  - Never copy `d`, `p`, `q`, `dp`, `dq`, `qi`, `priv`, or `k`.
- Re-export `makePublicKey` from `src/index.ts`.
- Delete the `verifyHSTokenWithSecretString` and `checkJwtFields` sections from [docs/api.md](../../docs/api.md). Point issuer, audience, and scope checks at `checkTokenValidness` and `verifyTokenWithPublicKey`. Document `makePublicKey` as the public-key stripping job.
- Leave the two functions unexported. Internal tests may still call them.

### Wave 10: JWT type header

- `signJwtWithPrivateKey` sets `typ` to `JWT` and stops setting `type`.
- `buildPortableHeader` does the same for every portable curve, including ES256K, which currently omits `typ`.
- Post-quantum signing already copies that protected header. Do not add a second header builder.
- Verification gains no `typ` requirement. Tests cover a token with no `typ` and a token whose header still has `type`.
- [docs/api.md](../../docs/api.md) says newly signed tokens carry `typ: "JWT"`.

## Follow-ups

Recorded here so this feature does not quietly drop them. They are out of these ten waves.

- Shared-secret results stay `true` / `false`. Unifying that with the asymmetric payload waits for the next major, per [specs/003-contract-hardening/plan.md](../003-contract-hardening/plan.md).
- Renames of `checkTokenValidness` and `IcheckTokenValidnessCredentials`, and removal of the `*Legacy` aliases, wait for that same major.
- The Vitest major (1 to 5) stays its own follow-up, per [specs/001-modernization-waves/plan.md](../001-modernization-waves/plan.md).
- The `noExplicitAny` warnings that do not fail `bun run lint`, and `index.load.test.ts` writing its probe under `dist/`, stay as recorded in the contract-hardening plan.
- A supported critical header extension, and any new algorithm family, is a later feature.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| Ten waves share one feature directory. The constitution prefers one feature per wave. | The ten slices close a single gap: the manual and the library disagree. Order is the risk order, and each slice is still releasable alone. | Ten feature directories would repeat [contracts/compatibility.md](./contracts/compatibility.md) and hide that sequence. Features 001, 002, and 003 already group ordered waves the same way. |
