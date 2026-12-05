# Data Model: Honest published contract

No persisted user data. The planning objects are the waves, the options
they change, and the published contract they must preserve.

## Wave

| Field | Meaning |
| --- | --- |
| id | `1` issuer and audience, `2` header key id, `3` critical extensions, `4` option honesty, `5` encryption names, `6` `RSA1_5` encrypt, `7` clock tolerance, `8` endpoint error family, `9` export list, `10` JWT type header |
| order | Must ship in id order. A later wave may start only after the previous one is green. |
| caller_visible | `yes` for all ten. Each requires the release note in [plan.md](./plan.md) and a matching `docs` edit. |
| depends_on | Previous wave id, or none for wave 1 |
| exit_check | Commands in [quickstart.md](./quickstart.md) for that wave |
| manual_edit | `docs/api.md` for every wave. `docs/getting-started.md` is not edited. |

### State

`planned` → `in progress` → `green` → `shipped`

A wave moves to `green` only when its exit check passes and
[contracts/compatibility.md](./contracts/compatibility.md) still holds.
`shipped` means the change is on `main`. Later waves do not reopen it
except to fix a regression they caused.

## Claim requirements

| Field | Meaning |
| --- | --- |
| requiredIssuer | When set, the payload `iss` must equal it. Checked on every path by `assertClaims`. |
| requiredAudiences | When non-empty, the payload `aud` (string or array) must contain at least one listed value. |
| requiredScopes | Unchanged. Still enforced by `assertClaims`. |
| clockTolerance | Whole seconds, default `0`, from wave 7. `exp` fails at `exp <= now - tolerance`. `nbf` fails at `nbf > now + tolerance`. |

## Sign options

| Field | Meaning |
| --- | --- |
| kid | Fourth argument. Protected-header key id. Not copied into the payload. |
| keyId | Fifth argument. Same header field. |
| conflict | Both set to different strings. Signing throws and returns no token. |
| payload kid | A `kid` the caller placed on the payload stays. It does not select verification keys. |

## Encryption expectations

| Field | Meaning |
| --- | --- |
| expectedAlg | When set, must equal the protected-header key-management algorithm. Otherwise `AlgorithmMismatchError` and no plaintext. |
| expectedEnc | When set, must equal the protected-header content-encryption algorithm. Same failure. |
| omitted | No new requirement. The import default for a missing `expectedAlg` stays `RSA-OAEP`. |
| RSA1_5 encrypt | Refused from wave 6. Decrypt of an existing compact token still returns plaintext. |

## Algorithm role

| Role | Names | Verify as a signed token |
| --- | --- | --- |
| Signature | The signature names already accepted, including the three ML-DSA sets and the portable curves | Still succeeds |
| Key management | `RSA1_5`, `dir`, `A128KW`, `A192KW`, `A256KW`, `A128GCMKW`, `A192GCMKW`, `A256GCMKW`, `PBES2-HS256+A128KW`, `PBES2-HS384+A192KW`, `PBES2-HS512+A256KW` | Fails with the invalid-algorithm error from wave 5. Encryption still works, except new `RSA1_5` encryption. |
| Content encryption | The six names in `JweContentEncryption` | Fails as a signature. Encryption is unchanged. |

## Public key projection

`makePublicKey`, from wave 9, returns a key that can verify or encrypt.

| Key type | Kept | Never copied |
| --- | --- | --- |
| RSA | `n`, `e`, plus the common public fields | `d`, `p`, `q`, `dp`, `dq`, `qi` |
| EC | `crv`, `x`, `y`, plus the common public fields | `d` |
| OKP | `crv`, `x`, plus the common public fields | `d` |
| AKP | `pub`, plus the common public fields | `priv` |
| oct | Common public fields only | `k` |

Common public fields are `kty`, `kid`, `use`, `alg`, and any present
`x5c`, `x5t`, `x5tS256`, and `x5u`. Missing fields are not invented.

## Published contract

Not redefined here. The contract is the behavior already described in:

- [docs/getting-started.md](../../docs/getting-started.md)
- [docs/api.md](../../docs/api.md)
- [docs/runtime-compatibility.md](../../docs/runtime-compatibility.md)
- [docs/portable-algorithms.md](../../docs/portable-algorithms.md)
- [docs/migration.md](../../docs/migration.md)

Vulnerability intake stays in [SECURITY.md](../../SECURITY.md). It is not restated here.

Invariants that waves must preserve are listed in
[contracts/compatibility.md](./contracts/compatibility.md).

## Validation rules

- A wave cannot be `green` if getting-started examples need edits.
- `caller_visible: yes` is invalid unless `manual_edit` names a page.
- Wave 1 cannot change the shared-secret `true` / `false` results.
- Wave 5 cannot remove an enum member or a JWE round-trip other than the `RSA1_5` encrypt refusal, which is wave 6.
- Wave 6 cannot refuse `RSA1_5` decryption.
- Wave 7 cannot accept a fractional or negative tolerance.
- Wave 9 cannot export `verifyHSTokenWithSecretString` or `checkJwtFields`.
- Wave 10 cannot reject a token because `typ` is absent.
- No wave may log a secret, a token, or a private key.
