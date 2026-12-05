# Feature Specification: Honest published contract

**Feature Branch**: `004-honest-contract`

**Created**: 2026-12-05

**Status**: Implemented

**Input**: User description: "Plan 10 next waves for keylab"

## Context

The modernization, algorithm, and contract-hardening waves are already
shipped. What remains is a set of places where the product manual
describes a behavior the library does not perform, or where a dangerous
name is still treated as a signature. These ten waves close those gaps
in caller-risk order. Each wave ships on its own. A later wave may slip
without making an earlier one unusable.

The caller-facing contract lives in [docs/](../../docs/README.md). This
spec links to those pages and does not restate them. Vulnerability
intake stays in [SECURITY.md](../../SECURITY.md).

Ship in this order:

1. Issuer and audience are enforced.
2. The documented key id is written to the protected header.
3. Unknown critical extensions are rejected.
4. Accepted options do what they say.
5. Encryption names are not treated as signature names.
6. `RSA1_5` stops wrapping new tokens.
7. Callers can allow a bounded clock skew.
8. Remote key-set failures use the documented error family.
9. The manual and the package list the same jobs.
10. New tokens identify themselves as JWTs.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Issuer and audience are enforced (Priority: P1)

A caller follows the verify example in
[docs/getting-started.md](../../docs/getting-started.md) and passes
`requiredIssuer` and `requiredAudiences` to `checkTokenValidness`, to
`createJwtMiddleware`, or to `createJwtHandler`. A token for a different
issuer or audience is rejected. Today those two options are not part of
the high-level credentials, so the example's checks do not run. The
lower-level verify job already enforces them.

**Why this priority**: The published getting-started example tells
callers they are pinning the issuer and the audience. A token for
another issuer is accepted. That is the same class of silent gap that
scope enforcement closed.

**Independent Test**: Sign a token for issuer A and audience `web-app`.
Verify it with `requiredIssuer` set to issuer B, and again with
`requiredAudiences` set to `other-app`. Both calls reject. Repeat for
one shared-secret algorithm and one asymmetric algorithm, through
`checkTokenValidness`, the middleware, and the generic handler.

**Acceptance Scenarios**:

1. **Given** `requiredIssuer` is set, **When** the token's issuer is missing or different, **Then** verification fails with `JsonWebTokenError` and no success result is returned, on the shared-secret path and on every asymmetric path.
2. **Given** `requiredAudiences` lists one or more audiences, **When** the token's audience (a string or an array) shares none of them, **Then** verification fails with `JsonWebTokenError`. **When** it shares at least one, **Then** that check passes.
3. **Given** the middleware is configured with either option and no custom error handler, **When** the check fails, **Then** the response status is 401. A missing scope is still 403.
4. **Given** the current getting-started sign and verify examples, **When** this wave ships, **Then** those examples still succeed without edits, and the issuer and audience in that verify example are actually checked.

---

### User Story 2 - The documented key id is a header (Priority: P1)

A caller signs with the fourth-argument `{ kid }` shown in
[docs/getting-started.md](../../docs/getting-started.md). That key id is
written to the protected header and is not copied into the payload. The
fifth-argument `{ keyId }` keeps setting the same header field.

**Why this priority**: Key lookup uses the header key id. The documented
call puts the id in the payload instead, so a verifier searching the
header does not find it. Callers who already use `{ keyId }` stay
working.

**Independent Test**: Sign with `{ kid: "key-1" }` as the fourth
argument and read the protected header and the payload. Sign again with
only the fifth-argument `{ keyId: "key-1" }` and confirm the same header
result.

**Acceptance Scenarios**:

1. **Given** a fourth-argument `kid`, **When** the token is signed, **Then** the protected header `kid` is that value and the payload does not gain a `kid` from that argument.
2. **Given** a fifth-argument `keyId` and no fourth-argument `kid`, **When** the token is signed, **Then** the protected header `kid` is that value.
3. **Given** both arguments are set to different values, **When** signing is attempted, **Then** signing fails and no token is returned.
4. **Given** both arguments are set to the same value, **When** the token is signed, **Then** the header carries that value once.
5. **Given** the caller already placed `kid` inside the payload object, **When** they also pass a header key id, **Then** the payload field stays as they wrote it.
6. **Given** a token that was signed before this wave, **When** it is verified, **Then** verification still succeeds. The same header rule applies to shared-secret, standard asymmetric, portable-curve, and post-quantum signatures.

---

### User Story 3 - Unknown critical extensions are rejected (Priority: P1)

A token whose protected header lists a critical extension is rejected
unless the library implements that extension. The library implements
none. A token that does not list any critical extension verifies as it
does today, on every algorithm.

**Why this priority**: A critical-extension marker means "reject this
token if you do not understand this." The portable-curve and
post-quantum paths currently verify the signature and never read that
marker, so a token the standard path would refuse can still be accepted.

**Independent Test**: Build a token with a critical-extension list of
one unknown name, signed with a shared secret, a standard asymmetric
algorithm, a portable curve, and a post-quantum algorithm. Each
verification fails and returns no payload. The same four tokens without
that list still verify.

**Acceptance Scenarios**:

1. **Given** a protected header with a non-empty critical-extension list, **When** the token is verified on any path, **Then** verification fails with `JsonWebTokenError` and no payload is returned.
2. **Given** a token with no critical-extension parameter, **When** it is verified, **Then** this wave does not change the result.
3. **Given** a critical-extension parameter that is not a list of strings, **When** the token is verified, **Then** verification fails with `MalformedTokenError`.
4. **Given** a critical-extension list that is empty, **When** the token is verified, **Then** the token is not rejected for that list.

---

### User Story 4 - Accepted options do what they say (Priority: P2)

A caller decrypting a token sets `expectedAlg` or `expectedEnc`. The
token's protected header must match the value they set, or decryption
fails and no plaintext comes back. Two credentials that are accepted
and have no effect, `domainUri` and `jwksLocalSet`, are marked
deprecated in the types and in [docs/api.md](../../docs/api.md).
`verifySsl` stays deprecated.

**Why this priority**: `expectedEnc` is accepted and ignored, so a
caller who pins the content-encryption algorithm still decrypts a token
that used a different one. The two unused credentials repeat the
`verifySsl` problem: an option that looks like protection and is not.

**Independent Test**: Encrypt with `A256GCM` and decrypt with
`expectedEnc` set to `A128GCM`. Decryption fails. Decrypt the same token
with `expectedEnc` set to `A256GCM`, and with `expectedEnc` omitted.
Both succeed. Confirm the manual marks `domainUri` and `jwksLocalSet`
deprecated and that passing either still does not change verification.

**Acceptance Scenarios**:

1. **Given** `expectedAlg` or `expectedEnc` is set to a value other than the protected header, **When** decryption runs, **Then** it fails with `AlgorithmMismatchError` and no plaintext is returned.
2. **Given** the expected value matches the header, or the option is omitted, **When** decryption runs with the right key, **Then** the original plaintext is returned.
3. **Given** a caller still passes `domainUri` or `jwksLocalSet`, **When** this wave ships, **Then** the call still runs, the option still has no effect, and the types and the API page say it is deprecated.

---

### User Story 5 - Encryption names are not signature names (Priority: P2)

A caller verifies a token whose algorithm is a key-management name or a
content-encryption name. Verification fails with the library's
invalid-algorithm failure and returns no payload. Those names still
encrypt and decrypt. Every signature algorithm the product already
accepts still verifies.

The key-management names on the signature path today are `RSA1_5`,
`dir`, `A128KW`, `A192KW`, `A256KW`, `A128GCMKW`, `A192GCMKW`,
`A256GCMKW`, `PBES2-HS256+A128KW`, `PBES2-HS384+A192KW`, and
`PBES2-HS512+A256KW`.

**Why this priority**: Those names are not signatures. Routing them
through signature verification invites a caller to treat an encryption
algorithm as proof that a token was signed.

**Independent Test**: Attempt verification with each name in the list
and with one content-encryption name. Each fails. A getting-started
sign-and-verify example still succeeds. An encryption round-trip that
uses `dir` and `A256GCM` still succeeds.

**Acceptance Scenarios**:

1. **Given** a token whose algorithm is one of the key-management names above, or a content-encryption name, **When** it is verified as a signed token, **Then** verification fails with the invalid-algorithm failure and no payload is returned.
2. **Given** a published signature algorithm, **When** a token signed with it is verified, **Then** verification still succeeds.
3. **Given** this wave ships, **When** a caller encrypts and decrypts with a key-management name other than `RSA1_5`, **Then** that round-trip still succeeds. `RSA1_5` is wave 6.

---

### User Story 6 - RSA1_5 stops wrapping new tokens (Priority: P2)

A caller asks to encrypt a new token with `RSA1_5`. Encryption fails
and no ciphertext is returned. A token that was already encrypted with
`RSA1_5` still decrypts. The published name remains, so existing source
that mentions it still builds. The API page marks the name deprecated
for new encryption.

**Why this priority**: `RSA1_5` is a padding oracle on RSA encryption.
Refusing new ciphertext shrinks the window. Decrypting old ciphertext
keeps existing data readable. It is separate from wave 5 so encryption
callers are not tied to the signature-path fix.

**Independent Test**: Call the published encrypt job with `RSA1_5` and
confirm it fails. Decrypt a ciphertext that was produced with `RSA1_5`
without that encrypt job and confirm the plaintext returns. The
getting-started encryption example uses `RSA-OAEP` and still succeeds
without edits.

**Acceptance Scenarios**:

1. **Given** `RSA1_5` as the key-management algorithm, **When** the published encrypt job runs, **Then** it fails with the invalid-algorithm failure and no ciphertext is returned.
2. **Given** a ciphertext already produced with `RSA1_5`, **When** it is decrypted with the matching key, **Then** the original plaintext is returned.
3. **Given** the published name `RSA1_5`, **When** this wave ships, **Then** the name still resolves and the API page marks new encryption with it deprecated.

---

### User Story 7 - Callers can allow a bounded clock skew (Priority: P3)

A caller sets `clockTolerance` to a whole number of seconds. A token
whose expiry or not-before is outside that window is rejected. A token
inside the window is accepted. When the option is omitted, the window
is zero and today's comparisons stay: an expiry at or before the
current second fails, and a not-before after the current second fails.

**Why this priority**: Issuers and verifiers do not share a clock.
Callers currently have no way to allow a small skew without turning
expiry off. The option is additive, so it waits until the silent
acceptances above are closed.

**Independent Test**: Sign a token that expired one second ago. Verify
without the option and confirm rejection. Verify with
`clockTolerance: 5` and confirm acceptance. Verify a token that expired
six seconds ago with that same tolerance and confirm rejection. Repeat
on one shared-secret algorithm, one portable curve, and one
post-quantum algorithm.

**Acceptance Scenarios**:

1. **Given** `clockTolerance` is omitted or zero, **When** a token is verified, **Then** expiry and not-before use the comparisons this story states, and a wrong shared-secret still resolves `false`.
2. **Given** a positive whole-number tolerance, **When** expiry is within that many seconds in the past, **Then** the token is not rejected for expiry. **When** it is older than that, **Then** `TokenExpiredError` is raised on every path.
3. **Given** a positive whole-number tolerance, **When** not-before is within that many seconds in the future, **Then** the token is not rejected for not-before. **When** it is further in the future, **Then** verification fails with `JsonWebTokenError` on every path, including shared-secret tokens, which today resolve `false` for that case.
4. **Given** a negative tolerance or a value that is not a whole number of seconds, **When** verification is attempted, **Then** it fails and no success result is returned.
5. **Given** the middleware or the generic handler is given `clockTolerance`, **When** a token is verified, **Then** the same window is applied.

---

### User Story 8 - Remote key-set failures join the documented family (Priority: P3)

A caller follows the error-handling section of
[docs/api.md](../../docs/api.md), which says the listed error classes
extend `JsonWebTokenError`. A failure to fetch a remote key set is
caught by that base class and still exposes status 502.

**Why this priority**: Callers who catch the documented base class miss
the endpoint failure today, because that class extends `Error` directly.
The status code is already correct. This does not change who can fetch
keys.

**Independent Test**: Point verification at a key-set URL that returns
a non-200 response. The thrown error is both the endpoint-failure class
and `JsonWebTokenError`, and its status code is 502.

**Acceptance Scenarios**:

1. **Given** a remote key set that does not return success, **When** verification fetches it, **Then** the error is a `JwksEndpointError`, is a `JsonWebTokenError`, and reports status 502.
2. **Given** a caller who catches `JwksEndpointError` by name, **When** this wave ships, **Then** that catch still works.
3. **Given** the other classes in the API error table, **When** this wave ships, **Then** they still extend `JsonWebTokenError`. `UnauthorizedError` and `EnvironmentError` stay outside that table and outside that base class.

---

### User Story 9 - The manual and the package list the same jobs (Priority: P3)

A caller copies a job from [docs/api.md](../../docs/api.md) and finds
it on the package entry. `makePublicKey` is exported. Given a private
key the library can generate, it returns a public key for that same
algorithm and includes none of the private fields (`d`, `p`, `q`, `dp`,
`dq`, `qi`, `priv`, or the symmetric secret `k`). `verifyHSTokenWithSecretString`
and `checkJwtFields` are removed from the manual. They stay unexported.
Issuer, audience, and scope checks are done by the verify jobs in
story 1, which also check the signature.

**Why this priority**: The manual currently names three helpers the
package does not export. One of them reads claims without checking the
signature, and its audience rule disagrees with the verify job. Shipping
it as a supported entry would invite an authorization check that never
verifies. Stripping a private key is a real job, and the current helper
drops the public fields of elliptic-curve, octet-key-pair, and
post-quantum keys, so it is fixed before it is exported.

**Independent Test**: Import `makePublicKey` from the package entry.
Pass an RSA private key, an elliptic-curve private key, an octet
key pair, and a post-quantum private key. Each result still verifies a
token signed by that private key, or still encrypts to that key, and
none of the private fields above appear. Confirm the package entry does
not export the two removed names, and that the API page no longer lists
them.

**Acceptance Scenarios**:

1. **Given** a private key of a type the library generates, **When** `makePublicKey` runs, **Then** the result contains the public fields that algorithm needs and none of the private fields listed in this story.
2. **Given** a symmetric key, **When** `makePublicKey` runs, **Then** the secret value is not in the result.
3. **Given** the API page after this wave, **When** a reader looks up signature verification or claim checks, **Then** the page points at the verify jobs and does not list `verifyHSTokenWithSecretString` or `checkJwtFields`.

---

### User Story 10 - New tokens identify themselves as JWTs (Priority: P4)

A token signed after this wave includes the standard type header `JWT`.
It does not include the non-standard `type` field the library writes
today. Verification does not start requiring a type header. Tokens that
already verify, including tokens that carry the old field and tokens
with no type header, still verify.

**Why this priority**: Interoperable verifiers look for the standard
type. This changes the header of newly signed tokens only, so it ships
last, after the checks that decide whether a token is accepted.

**Independent Test**: Sign one shared-secret token, one standard
asymmetric token, one portable-curve token, and one post-quantum token.
Each protected header includes `typ` of `JWT` and has no `type` field.
Verify a token that has no `typ` and a token that has the old `type`
field. Both succeed.

**Acceptance Scenarios**:

1. **Given** a token signed by the published sign job after this wave, **When** its protected header is read, **Then** `typ` is `JWT` and `type` is absent, for each of the four paths in the independent test.
2. **Given** a token with no type header, or with only the old `type` field, **When** it is verified, **Then** verification succeeds if the signature and the claims are valid.
3. **Given** the getting-started examples, **When** this wave ships, **Then** those examples still succeed without edits.

---

### Edge Cases

- `requiredAudiences` is omitted or empty. No audience check runs. The same is true for an omitted `requiredIssuer`.
- The token audience is a string. It matches when that string is one of the required audiences. An array matches when any entry is required.
- A shared-secret signature is wrong. Verification still resolves `false`. This wave does not turn that result into a thrown error.
- A shared-secret success still resolves `true`. The asymmetric success shape is unchanged.
- The fourth-argument key id and the fifth-argument key id are equal. The header is set once and signing succeeds.
- The caller put a different `kid` in the payload than the header key id. Both values are kept. Verification selects keys by the header.
- A critical-extension list contains a name the library does not implement, even if other names look familiar. The token is rejected.
- `expectedAlg` and `expectedEnc` are both set and only one mismatches. Decryption fails.
- `domainUri` or `jwksLocalSet` is passed together with a working `jwksUri` or `adhoc` key. Verification follows the working option. The deprecated option adds nothing.
- A content-encryption name is presented as a signature algorithm. It is rejected the same way as a key-management name.
- `RSA1_5` is used as a signature algorithm. Wave 5 rejects it. Wave 6 additionally refuses new encryption. Decrypt of old ciphertext still works after both waves.
- `clockTolerance` of zero and an omitted tolerance accept and reject the same timestamps.
- A token inside the tolerance is also wrong for issuer, audience, scope, or signature. Those checks still fail.
- The remote key set fails after a cached set has expired. The endpoint error is still the documented class. A fresh cached set is still used.
- `makePublicKey` is given a key that has only some of the certificate fields. Present public fields are kept. Missing fields are not invented.
- An older token's protected header has `type` and no `typ`. Verification does not require either field.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each wave MUST be releasable on its own and MUST leave the library usable if later waves slip.
- **FR-002**: Waves MUST ship in the order listed in Context.
- **FR-003**: Published getting-started flows MUST keep working after every wave, without edits to those examples.
- **FR-004**: This feature MUST NOT rename or remove `checkTokenValidness`, `IcheckTokenValidnessCredentials`, a published signature algorithm, or a published error class.
- **FR-005**: `requiredIssuer` and `requiredAudiences` MUST be enforced by `checkTokenValidness`, `createJwtMiddleware`, and `createJwtHandler` on every algorithm, using the audience rule in User Story 1.
- **FR-006**: A fourth-argument `kid` and a fifth-argument `keyId` MUST set the protected-header key id. The fourth argument MUST NOT be copied into the payload. Disagreeing values MUST fail signing.
- **FR-007**: A token with a critical extension the library does not implement MUST fail verification on every path, with no payload returned. The library implements no critical extensions in these waves.
- **FR-008**: When `expectedAlg` or `expectedEnc` is set, decryption MUST fail with `AlgorithmMismatchError` if the protected header differs. Omitting either option MUST NOT add a new requirement.
- **FR-009**: `domainUri` and `jwksLocalSet` MUST be marked deprecated in the types and in `docs/api.md` in the same wave. They MUST stay accepted and MUST stay without effect through the current major.
- **FR-010**: Key-management names and content-encryption names MUST NOT succeed as signature algorithms. Signature algorithms the product already accepts MUST keep verifying. Encryption round-trips for key-management names other than `RSA1_5` MUST keep working.
- **FR-011**: The published encrypt job MUST refuse `RSA1_5`. Decryption of ciphertext already produced with `RSA1_5` MUST still return the plaintext. The name MUST remain published and MUST be marked deprecated for new encryption in `docs/api.md`.
- **FR-012**: `clockTolerance` MUST be a whole number of seconds, zero or greater, defaulting to zero. Expiry and not-before MUST honor it on every path, including both adapters. A wrong shared-secret MUST still resolve `false`.
- **FR-013**: `JwksEndpointError` MUST extend `JsonWebTokenError` and MUST keep status 502. `UnauthorizedError` and `EnvironmentError` MUST remain direct errors outside the API error table.
- **FR-014**: `makePublicKey` MUST be exported, MUST keep the public fields of RSA, elliptic-curve, octet-key-pair, and post-quantum keys, and MUST omit `d`, `p`, `q`, `dp`, `dq`, `qi`, `priv`, and `k`.
- **FR-015**: `verifyHSTokenWithSecretString` and `checkJwtFields` MUST remain unexported, and `docs/api.md` MUST stop listing them in the same wave.
- **FR-016**: Tokens signed after wave 10 MUST carry protected-header `typ` of `JWT` and MUST NOT carry `type`. Verification MUST NOT require `typ`.
- **FR-017**: A wave that changes caller-visible behavior MUST update the matching page under `docs/` in the same change.
- **FR-018**: Planning notes MUST link to `docs/` and `SECURITY.md` and MUST NOT copy those pages.
- **FR-019**: These waves MUST NOT add `none`, MUST NOT skip verification, MUST NOT log secrets, tokens, or private keys, and MUST NOT run server-only cryptography because the package was imported.

### Key Entities

- **Wave**: One shippable slice with an order, an acceptance check, and a note of whether callers can observe it. Later waves depend on earlier ones only for sequence, not for the library staying usable.
- **Verification path**: Shared-secret, standard asymmetric, portable curve, and post-quantum. Stories 1, 3, 5, 7, and 10 cover all four.
- **Published option**: A field the types or the manual already accept. It either gains the behavior its name describes or is marked deprecated in the same wave.
- **Algorithm role**: Signature, key management, or content encryption. Only signature names succeed on the verify-a-signed-token job.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After wave 1, a wrong issuer and a wrong audience are each rejected for a shared-secret algorithm and an asymmetric algorithm, on the high-level verify job and on both adapters, and 100% of the current getting-started examples still succeed unchanged.
- **SC-002**: After wave 2, every token signed with the getting-started key-id argument carries that id in the protected header, and the payload does not gain a key id from that argument. Tokens signed with only the fifth argument still do.
- **SC-003**: After wave 3, a token that declares one unknown critical extension is rejected on all four verification paths, and the same tokens without that extension still verify.
- **SC-004**: After wave 4, decryption with a mismatched content-encryption expectation returns no plaintext in every case tried, and the API page marks both inert credentials deprecated.
- **SC-005**: After wave 5, all 11 key-management names fail signature verification, and the getting-started sign-and-verify example still succeeds.
- **SC-006**: After wave 6, new `RSA1_5` encryption returns no ciphertext, and a ciphertext produced with `RSA1_5` before the refusal still decrypts.
- **SC-007**: After wave 7, a token expired by fewer seconds than the tolerance is accepted, a token expired by more seconds is rejected, and with the tolerance omitted a token expired one second ago is rejected. The same three results hold for a not-before claim in the future.
- **SC-008**: After wave 8, a failed remote key-set fetch is caught by the documented base error class and still reports status 502.
- **SC-009**: After wave 9, `makePublicKey` is importable from the package entry, its result for each generated key type verifies or encrypts without a private field, and the API page lists neither unexported helper.
- **SC-010**: After wave 10, newly signed tokens on all four paths include the JWT type header and omit the non-standard type field. A token with no type header still verifies.
- **SC-011**: A reader can stop after any wave and still complete the jobs in the product manual, including the behavior earlier waves shipped.
- **SC-012**: Planning documents for this feature contain links to the product manual and the security policy, and they contain no copied API, migration, runtime, or security sections.

## Assumptions

- The current major stays compatible. Published names stay. New fields on the verify credentials are additions.
- A wrong shared-secret still resolves `false`, and a valid shared-secret still resolves `true`. Unifying those return shapes waits for a later major, as decided in `specs/003-contract-hardening/plan.md`.
- Audience matching means at least one required audience is present. That is the rule the lower-level verify job already uses. The unexported claim helper's stricter rule is not promoted.
- `domainUri` and `jwksLocalSet` are deprecated instead of implemented. In-memory keys already have the published `adhoc` option. A second local-key option would split that job.
- Clock tolerance is measured in whole seconds because token times are whole seconds. The default is zero, which keeps today's comparisons.
- The shared-secret not-before failure changes from a `false` result to `JsonWebTokenError` when wave 7 ships, including when the tolerance is zero. The wrong-secret result does not change.
- No critical header extension is in scope. Adding one would be a later feature.
- `RSA1_5` stays as a published name so existing source keeps building. Only new encryption is refused.
- `verifyHSTokenWithSecretString` and `checkJwtFields` stay in the tree for the checks that already call them. They are not a supported entry.
- Verification does not start requiring `typ`. Requiring it would reject tokens the library already issued.
- These waves do not rename `checkTokenValidness` or `IcheckTokenValidnessCredentials`, do not remove the legacy type aliases, do not change the test-runner major, do not clear the remaining untyped holes in the library source, and do not move the load probe out of the published build directory. Those stay recorded follow-ups.
- New algorithm families stay out. That includes key encapsulation, hybrid encryption, and hash-based signatures.
- `docs/` remains the only consumer manual. The waves in `specs/001-modernization-waves/`, `specs/002-more-algorithms/`, and `specs/003-contract-hardening/` are not reopened.
- Server-only cryptography may remain a fallback when a caller asks for an operation the portable path cannot do. It must not run because the library was loaded.
