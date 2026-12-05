# Compatibility contract

This is the invariant set for the ten waves. Caller-facing behavior
stays in `docs/`. This file does not restate those pages.

## Must remain true after every wave

- The package entry stays `src/index.ts`, with the current `exports` map
  (`types`, `import`, `require`).
- Getting-started flows for key generation, signing, in-memory verify,
  JWKS verify, and JWE still succeed with the same calls.
- `checkTokenValidness` and `IcheckTokenValidnessCredentials` keep their
  names. The `*Legacy` type aliases stay exported.
- A valid shared-secret verification still resolves `true`. A wrong
  shared-secret still resolves `false`.
- An asymmetric success still returns the payload and the protected
  header.
- Published algorithm names already in `src/enums.ts` keep their string
  values, including `RSA1_5`.
- Signature algorithms the product already accepts still verify,
  including `ES256K`, `Ed448`, `X448`, and the three ML-DSA sets.
- `encryptJwe` / `decryptJwe` still round-trip the key-management names
  other than new `RSA1_5` encryption. `enc` stays a string.
- `node:crypto` is loaded only when a server-side fallback runs, not
  when the module is imported.
- The post-quantum implementation loads only when an ML-DSA operation
  runs.
- `none` stays unsupported. Verification is not skipped. Secrets,
  tokens, private keys, and ML-DSA seeds are not logged.
- `verifySsl` stays deprecated and without effect.
- `UnauthorizedError` and `EnvironmentError` stay outside
  `JsonWebTokenError`.
- Vulnerability intake stays in [SECURITY.md](../../../SECURITY.md).

## Allowed inside a wave

- The behavior named for that wave in [data-model.md](../data-model.md).
- A `docs/api.md` edit named by that wave's `manual_edit`.
- Tests that cover the new check on each path that wave claims.
- A deprecation annotation on `domainUri`, `jwksLocalSet`, or `RSA1_5`.
- Re-exporting `makePublicKey` from `src/index.ts` in wave 9 only.

## Not allowed inside these waves

- A second consumer guide under `specs/` or elsewhere.
- A public rename, a removal of an algorithm name, or a removal of an
  error class.
- Unifying the shared-secret `true` / `false` results with the
  asymmetric return shape.
- Removing the `*Legacy` aliases.
- Exporting `verifyHSTokenWithSecretString` or `checkJwtFields`.
- Requiring `typ` during verification.
- Implementing a critical header extension.
- A `jose` upgrade, a Vitest major, a new dependency, or a new
  algorithm family.
- Logging key material while debugging a failed check.
