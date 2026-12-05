# Quickstart: validating a contract wave

Planning artifacts only. Do not copy pages out of `docs/`. Behavior
and examples live there; this file is how to tell a wave is done.

## Prerequisites

- Bun 1.2.11, as pinned in `package.json`
- Dependencies installed with `bun install --frozen-lockfile`

## Every wave

```bash
bun run test
bun run lint
bun run typecheck
bun run build
```

Expected: all four exit 0. Coverage stays at 100% for statements,
branches, functions, and lines. Getting-started examples are unchanged.
[contracts/compatibility.md](./contracts/compatibility.md) still holds.

## Wave 1 — Issuer and audience

- `checkTokenValidness`, `createJwtMiddleware`, and `createJwtHandler`
  reject a wrong issuer and a wrong audience for one shared-secret
  algorithm and one asymmetric algorithm.
- A matching issuer and an audience that overlaps in one value still
  succeed. An empty or omitted audience list adds no check.
- The middleware responds 401 for an issuer failure and 403 for a
  missing scope.
- A wrong shared-secret still resolves `false`. A valid one still
  resolves `true`.
- `docs/api.md` names the two options. `docs/getting-started.md` is
  unchanged.

## Wave 2 — Header key id

- Signing with fourth-argument `{ kid }` sets the protected header and
  does not add `kid` to the payload. Fifth-argument `{ keyId }` does
  the same.
- Disagreeing values fail signing. Equal values set the header once.
- A `kid` already on the payload is unchanged.
- A token signed before the wave still verifies.
- The check covers a shared-secret algorithm, a portable curve, and a
  post-quantum algorithm.

## Wave 3 — Critical extensions

- A header `crit` of one unknown string fails with `JsonWebTokenError`
  and no payload, on all four verification paths, and the check runs
  before signature verification.
- A missing `crit` and an empty array still verify.
- A `crit` that is not a list of strings fails with
  `MalformedTokenError`.

## Wave 4 — Option honesty

- `expectedEnc` set to a different content-encryption name returns no
  plaintext and throws `AlgorithmMismatchError`. A matching value, and
  an omitted value, still decrypt.
- The same three cases hold for `expectedAlg`.
- Passing `domainUri` or `jwksLocalSet` does not change verification.
  Both are `@deprecated` in the types and deprecated in `docs/api.md`.

## Wave 5 — Encryption names

- Each of the 11 key-management names in [data-model.md](./data-model.md)
  fails signature verification with the invalid-algorithm error.
- One content-encryption name fails the same way.
- An ES256 getting-started style sign-and-verify still succeeds.
- A `dir` + `A256GCM` encrypt/decrypt round-trip still succeeds.

## Wave 6 — RSA1_5 encrypt

- `encryptJwe` with `RSA1_5` throws the invalid-algorithm error and
  returns no ciphertext.
- An RSA1_5 + AES-GCM compact token built outside `encryptJwe` still
  decrypts. `jose` 6 cannot produce that ciphertext; the fixture uses
  the runtime's RSA PKCS#1 v1.5 unwrap.
- `JwtAlgorithmsEnum.RSA1_5` still exists and is deprecated.
- `docs/api.md` says new encryption is deprecated and old ciphertext
  still decrypts.

## Wave 7 — Clock tolerance

- Omitted tolerance and `0` reject a token expired one second ago.
- `clockTolerance: 5` accepts a token expired one second ago and
  rejects one expired six seconds ago, on a shared-secret algorithm, a
  portable curve, and a post-quantum algorithm.
- The same three results hold for a not-before claim in the future.
  The shared-secret not-before failure is `JsonWebTokenError`.
- A fractional or negative tolerance fails before cryptographic work.
- A wrong shared-secret still resolves `false`.
- Both adapters honor the option.

## Wave 8 — Endpoint error family

- A non-200 key-set response throws `JwksEndpointError`, the error is
  a `JsonWebTokenError`, and `statusCode` is 502.
- `UnauthorizedError` and `EnvironmentError` are not instances of
  `JsonWebTokenError`.
- `docs/api.md` limits the base-class sentence to the table.

## Wave 9 — Export list

- `makePublicKey` imports from the package entry.
- An RSA key, an elliptic-curve key, an octet key pair, and a
  post-quantum key each produce a result that still verifies a token
  signed by the private key, or still encrypts to that key.
- `d`, `p`, `q`, `dp`, `dq`, `qi`, `priv`, and `k` are absent from
  every result.
- The package entry does not export `verifyHSTokenWithSecretString` or
  `checkJwtFields`, and `docs/api.md` no longer lists them.

## Wave 10 — JWT type header

- A newly signed shared-secret token, standard asymmetric token,
  portable-curve token, and post-quantum token each have `typ` of
  `JWT` and no `type` field.
- A token with no `typ`, and a token with only the old `type` field,
  still verify.
- `docs/getting-started.md` is unchanged.
