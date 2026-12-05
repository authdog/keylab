# Research: Honest published contract

Resolved decisions for [plan.md](./plan.md). No clarification markers
remain in the technical context.

## Decision: One claim gate

**Decision**: Issuer, audience, expiry, not-before, and scopes are
enforced by `assertClaims` after the signature succeeds. `jwtVerify` is
not given `issuer` or `audience`.

**Rationale**: `assertClaims` already implements the audience rule the
spec requires: at least one required audience matches, whether the
token's audience is a string or an array. `checkJwtFields` requires
every audience when the claim is an array, and it ignores a missing
issuer. Promoting that helper would disagree with
`verifyTokenWithPublicKey`. Passing audience into `jose` as well would
keep a second rule that this feature does not control.

**Alternatives considered**: Keep `jose`'s audience check and delete
`assertClaims` for those claims (portable and post-quantum tokens never
enter `jose`, so the gap that let expired portable tokens through would
come back). Export `checkJwtFields` and document its stricter rule
(two audience rules for one job).

## Decision: Where critical extensions are rejected

**Decision**: Reject `crit` in a shared helper that runs before
signature verification on `checkTokenValidness`,
`verifyHSTokenWithSecretString`, and `verifyTokenWithPublicKey`.

**Rationale**: `jose` rejects unknown `crit` as a token-invalid error,
which this library maps to `MalformedTokenError`. The spec requires
`JsonWebTokenError` for a real list of unknown names, and
`MalformedTokenError` only when `crit` is not a list of strings. The
portable and post-quantum verifiers never read the header parameter.
Checking first makes all four paths agree and keeps `jose` from
choosing the class. `jose` also rejects an empty `crit` array before
it checks the signature. An empty list is not a rejection, so those
tokens are signature-checked outside `jose` and then use the same
claim gate.

**Alternatives considered**: Rely on `jose` for the standard path and
add a check only on the portable paths (two classes for one header).
Accept a `crit` name the library echoes but does not implement (the
spec says none are implemented).

## Decision: Inert credentials are deprecated

**Decision**: `domainUri` and `jwksLocalSet` stay on the types, stay
unread, and are marked deprecated the way `verifySsl` already is.

**Rationale**: `domainUri` has no second behavior beside `jwksUri`.
`jwksLocalSet` is a single key object, and `adhoc` is already the
published in-memory key. Implementing either would add a second way to
do a job the manual already names. Removing the fields in this major
would break source that still passes them.

**Alternatives considered**: Implement `jwksLocalSet` as another adhoc
key (two options, one behavior). Reject the fields in this major
(a break for a no-op, with no security gain).

## Decision: `expectedAlg` default stays

**Decision**: A set `expectedAlg` or `expectedEnc` is compared to the
protected header before plaintext is returned. When `expectedAlg` is
omitted, key import keeps the current `"RSA-OAEP"` default.

**Rationale**: Callers who decrypt RSA-OAEP PEM keys without
`expectedAlg` depend on that default. The spec forbids adding a
requirement when the option is omitted. The header comparison is the
new behavior, and it runs only for an option the caller set.

**Alternatives considered**: Require `expectedAlg` always (breaks
current decrypt calls). Infer the import algorithm from the header
when the option is omitted (a separate change, and a PEM import still
needs an algorithm hint).

## Decision: Encryption names leave the signature switch

**Decision**: Delete the key-management arms from `checkTokenValidness`
so they hit the existing invalid-algorithm error. Leave them on
`getKeyPair` and on JWE. Cover content-encryption names with a test
even though they are already outside the switch.

**Rationale**: Those arms call `verifyTokenWithPublicKey`, which is a
signature verifier. A content-encryption name is the same mistake and
is one edit away from growing an arm of its own. The test is the guard.

**Alternatives considered**: A denylist checked before the switch (a
second list to keep in sync with `JwtAlgorithmsEnum`). Removing the
enum members (breaks source that still names them for encryption).

## Decision: `RSA1_5` ciphertext for the decrypt test

**Decision**: `encryptJwe` refuses `RSA1_5`. The decrypt regression
builds the compact ciphertext outside `encryptJwe` and does not call it.
`jose` 6.2.3 rejects `RSA1_5` on import and on decrypt, so the fixture
wraps the content-encryption key with the runtime's RSA PKCS#1 v1.5
and encrypts with AES-GCM. Decryption of that ciphertext uses the same
unwrap, not `jose`.

**Rationale**: After the refusal, the published encrypt job cannot
produce the fixture. Decryption is still a published job and needs a
ciphertext. Building it one layer down keeps the refusal honest, and
staying off `jose` for this algorithm matches what `jose` 6 can do.

**Alternatives considered**: A checked-in ciphertext (opaque, and it
rots if the fixture key is regenerated). Allowing `encryptJwe` under a
test-only flag (a back door in the published job).

## Decision: Clock tolerance units and the shared-secret not-before

**Decision**: Tolerance is whole seconds. `assertClaims` uses
`exp <= now - tolerance` and `nbf > now + tolerance`. The same number
is passed to `jwtVerify` as `clockTolerance`. A shared-secret not-before
failure becomes `JsonWebTokenError`. A bad shared-secret signature
stays `null`.

**Rationale**: Token times are whole seconds, so a fractional tolerance
has no reading that matches both `jose` and `assertClaims`. Passing the
number into `jose` is required: otherwise `jose` rejects a token inside
the window before `assertClaims` can accept it. Mapping not-before on
the shared-secret path removes the last claim that resolves `false`
for a reason other than the signature. The spec keeps the signature
result.

**Alternatives considered**: Apply tolerance only in `assertClaims` and
turn off `jose` time checks (easy to drift, and `jose` has no switch
that disables `nbf` alone). Leave shared-secret not-before as `false`
(the four paths would disagree at tolerance zero, which the spec
forbids).

## Decision: `JwksEndpointError` joins the base class

**Decision**: Extend `JsonWebTokenError` the way
`InsufficientScopeError` does. Keep `code` and `statusCode` at 502.
Leave `UnauthorizedError` and `EnvironmentError` as direct `Error`
subclasses. Narrow the API sentence to the classes in the table.

**Rationale**: The table already lists `JwksEndpointError` and the page
says the listed classes extend the base. The code does not. The other
two classes are not in the table. Pulling them in would make
`instanceof JsonWebTokenError` catch environment failures the page
does not describe.

**Alternatives considered**: Change the manual to say the endpoint
error extends `Error` (the page would keep a special case callers
already miss). Make every exported error extend the base (wider than
the table).

## Decision: Fix `makePublicKey` before exporting it

**Decision**: Export `makePublicKey` only after it keeps `n`/`e`,
`crv`/`x`/`y`, `crv`/`x`, or `pub` for the key types the library
generates, and never copies `d`, `p`, `q`, `dp`, `dq`, `qi`, `priv`,
or `k`.

**Rationale**: The function today copies a fixed RSA-shaped field list.
An elliptic-curve, octet-key-pair, or post-quantum result cannot verify
or encrypt. Exporting that result would publish a helper that drops the
public key. The two unexported names stay unexported because one
duplicates shared-secret verify and the other checks claims without a
signature.

**Alternatives considered**: Export the function unchanged and document
RSA only (callers with the keys from `getKeyPair` would strip the
public half). Export `checkJwtFields` with a warning (a supported
authorization check that does not verify).

## Decision: Type header on new tokens only

**Decision**: Newly signed tokens set `typ` to `JWT` and omit `type`,
including ES256K. Verification does not require `typ`.

**Rationale**: Interoperable verifiers read `typ`. The current `type`
field is not that parameter, and ES256K omits both. Requiring `typ` on
verify would reject tokens this library has already issued. Old tokens
keep verifying because nothing reads the field.

**Alternatives considered**: Write both `typ` and `type` (keeps a
non-standard field in every new signature). Require `typ` on verify
(breaks the installed base). Leave ES256K without `typ` (the four sign
paths would disagree).
