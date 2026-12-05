---
description: "Task list for the honest published contract"
---

# Tasks: Honest published contract

**Input**: Design documents from `/specs/004-honest-contract/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/compatibility.md, quickstart.md

**Tests**: Each wave adds the checks named in `specs/004-honest-contract/quickstart.md`. The current suite must stay green, including 100% coverage.

**Organization**: One phase per wave. Waves ship in id order. A later wave starts only after the previous one is green.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: `US1` issuer and audience through `US10` JWT type header
- Paths are repository-relative

## Path Conventions

- Library code: `src/`
- Product manual: `docs/` (only the pages a task names)
- Planning: `specs/004-honest-contract/`

## Phase 1: Setup

**Purpose**: Confirm the tree this feature builds on

- [x] T001 Run `bun run test` from the repository root and stop if it fails

---

## Phase 2: Foundational

**Purpose**: Shared claim and header checks that later waves call

**⚠️ CRITICAL**: No wave work starts until this phase is complete

- [x] T002 Add `normalizeClockTolerance`, `assertCriticalHeader`, and `isEmptyCrit` in `src/vendors/jwt/claims.ts`, and cover them in `src/vendors/jwt/claims.test.ts`
- [x] T003 Add `requiredIssuer`, `requiredAudiences`, and `clockTolerance` to the credential types in `src/vendors/jwt/jwt-types.ts` and `src/vendors/jwks/jwks-types.ts`, and mark `domainUri` and `jwksLocalSet` `@deprecated`

**Checkpoint**: Claim helpers exist and the credential types name the options the manual already documents

---

## Phase 3: User Story 1 - Issuer and audience are enforced (Priority: P1) 🎯 MVP

**Goal**: `checkTokenValidness`, `createJwtMiddleware`, and `createJwtHandler` enforce issuer and audience after a valid signature. Audience match is any overlap. `jose` is not given issuer or audience.

**Independent Test**: A shared-secret token and an ES256 token with the right issuer and any overlapping audience succeed. A wrong issuer or audience is `JsonWebTokenError`. Middleware returns 401. A wrong shared secret still resolves `false`.

### Tests for User Story 1

- [x] T004 [US1] Cover issuer, audience, middleware 401, and handler failure in `src/vendors/jwt/honest-contract.test.ts`

### Implementation for User Story 1

- [x] T005 [US1] Call `assertClaims` from `src/vendors/jwt/jwt-verify.ts` and `src/vendors/jwks/jwks.ts` without passing issuer or audience into `jwtVerify`
- [x] T006 [US1] Forward `requiredIssuer` and `requiredAudiences` from `src/vendors/middleware/middleware.ts`
- [x] T007 [US1] Document issuer and audience on `checkTokenValidness` in `docs/api.md`

**Checkpoint**: User Story 1 is independently releasable

---

## Phase 4: User Story 2 - The documented key id is a header (Priority: P1)

**Goal**: The fourth-argument `kid` and fifth-argument `keyId` set the protected header and are not copied into the payload.

**Independent Test**: A header `kid` verifies. Differing `kid` and `keyId` throw `JsonWebTokenError` and return no token. A payload `kid` stays in the payload.

### Tests for User Story 2

- [x] T008 [US2] Cover header `kid`, `keyId`, equal values, disagreement, and a preserved payload `kid` in `src/vendors/jwt/honest-contract.test.ts`

### Implementation for User Story 2

- [x] T009 [US2] Set protected-header `kid` in `src/vendors/jwt/jwt-sign.ts` and stop spreading signing options into the payload
- [x] T010 [US2] Update protected-header expectations in `src/vendors/jwks/jwks.test.ts` and the signing section of `docs/api.md`

**Checkpoint**: User Story 2 is independently releasable

---

## Phase 5: User Story 3 - Unknown critical extensions are rejected (Priority: P1)

**Goal**: A non-empty `crit` list fails with `JsonWebTokenError` before signature verification. An empty list is not a rejection.

**Independent Test**: Crafted tokens with `crit: ["bork"]` fail on the shared-secret, ES256, ES256K, and ML-DSA paths with "critical extension is not supported". A signed empty list still verifies.

### Tests for User Story 3

- [x] T011 [US3] Cover non-empty and empty `crit` in `src/vendors/jwt/honest-contract.test.ts` and `src/vendors/jwt/claims.test.ts`

### Implementation for User Story 3

- [x] T012 [US3] Call `assertCriticalHeader` before `jose` in `src/vendors/jwt/jwt-verify.ts` and `src/vendors/jwks/jwks.ts`
- [x] T013 [US3] Verify a signed empty `crit` list outside `jose` in `src/vendors/jwt/empty-crit.ts`, because `jose` rejects that array before checking the signature

**Checkpoint**: User Story 3 is independently releasable

---

## Phase 6: User Story 4 - Accepted options do what they say (Priority: P2)

**Goal**: `expectedAlg` and `expectedEnc` are compared to the protected header before plaintext is returned. `domainUri` and `jwksLocalSet` stay accepted and have no effect.

**Independent Test**: A mismatched expectation throws `AlgorithmMismatchError` and returns no plaintext. Omitting an expectation adds no requirement. A verify call that still passes the deprecated options succeeds.

### Tests for User Story 4

- [x] T014 [P] [US4] Cover `expectedAlg` and `expectedEnc` mismatches in `src/vendors/jwe/jwe.test.ts`
- [x] T015 [P] [US4] Cover a successful verify that still passes `domainUri` and `jwksLocalSet` in `src/vendors/jwt/honest-contract.test.ts`

### Implementation for User Story 4

- [x] T016 [US4] Compare the protected header in `src/vendors/jwe/jwe.ts` before returning plaintext, and keep the import default `"RSA-OAEP"` when `expectedAlg` is omitted
- [x] T017 [US4] Document the deprecated options and the expectation check in `docs/api.md`

**Checkpoint**: User Story 4 is independently releasable

---

## Phase 7: User Story 5 - Encryption names are not signature names (Priority: P2)

**Goal**: Key-management and content-encryption names fail signature verification with the invalid-algorithm error. Signature algorithms and non-`RSA1_5` encryption round-trips stay.

**Independent Test**: `dir`, `A256KW`, `RSA1_5`, and `A256GCM` used as signature algorithms throw "invalid algorithm".

### Tests for User Story 5

- [x] T018 [US5] Cover those four names in `src/vendors/jwt/honest-contract.test.ts`

### Implementation for User Story 5

- [x] T019 [US5] Remove the key-management arms from the signature switch in `src/vendors/jwt/jwt-verify.ts`
- [x] T020 [US5] Document that those names are not signature algorithms in `docs/api.md`

**Checkpoint**: User Story 5 is independently releasable

---

## Phase 8: User Story 6 - RSA1_5 stops wrapping new tokens (Priority: P2)

**Goal**: `encryptJwe` refuses `RSA1_5`. Existing AES-GCM ciphertext still decrypts. The enum member stays, marked deprecated.

**Independent Test**: `encryptJwe` with `RSA1_5` throws "invalid algorithm" and returns no ciphertext. A compact token built outside `encryptJwe` still decrypts. `jose` 6 cannot build or decrypt that algorithm, so the fixture and the decrypt path use the runtime RSA PKCS#1 v1.5 unwrap.

### Tests for User Story 6

- [x] T021 [US6] Cover the encrypt refusal and the decrypt fixture in `src/vendors/jwe/jwe.test.ts`

### Implementation for User Story 6

- [x] T022 [US6] Refuse `alg === "RSA1_5"` in `encryptJwe` and decrypt existing AES-GCM ciphertext in `decryptRsa1_5` in `src/vendors/jwe/jwe.ts`
- [x] T023 [US6] Mark `JwtAlgorithmsEnum.RSA1_5` `@deprecated` in `src/enums.ts` and say so in `docs/api.md`

**Checkpoint**: User Story 6 is independently releasable

---

## Phase 9: User Story 7 - Callers can allow a bounded clock skew (Priority: P3)

**Goal**: `clockTolerance` is a whole number of seconds, applied to `exp` and `nbf` on every verify path, and passed to `jwtVerify`.

**Independent Test**: Tolerance `5` accepts a token expired one second ago and rejects one expired six seconds ago. A not-before failure on a shared secret throws `JsonWebTokenError`. A fractional tolerance throws before any crypto. A wrong shared secret still resolves `false`.

### Tests for User Story 7

- [x] T024 [US7] Cover shared-secret skew, not-before, a wrong secret, and portable ES256K tolerance in `src/vendors/jwt/honest-contract.test.ts`

### Implementation for User Story 7

- [x] T025 [US7] Apply `normalizeClockTolerance` and pass `clockTolerance` into `jwtVerify` from `src/vendors/jwt/jwt-verify.ts` and `src/vendors/jwks/jwks.ts`
- [x] T026 [US7] Map a shared-secret `nbf` failure to `JsonWebTokenError` in `src/vendors/jwt/jwt-verify.ts`
- [x] T027 [US7] Forward `clockTolerance` from `src/vendors/middleware/middleware.ts` and document it in `docs/api.md`

**Checkpoint**: User Story 7 is independently releasable

---

## Phase 10: User Story 8 - Remote key-set failures join the documented family (Priority: P3)

**Goal**: `JwksEndpointError` extends `JsonWebTokenError`. `code` and `statusCode` stay 502. `UnauthorizedError` and `EnvironmentError` stay direct `Error` subclasses.

**Independent Test**: `JwksEndpointError` is an instance of `JsonWebTokenError`. The other two are not.

### Tests for User Story 8

- [x] T028 [US8] Assert the inheritance in `src/errors/errors.test.ts`

### Implementation for User Story 8

- [x] T029 [US8] Extend `JsonWebTokenError` from `src/errors/jwks-endpoint.ts` and narrow the lead sentence in `docs/api.md` to the classes in the table

**Checkpoint**: User Story 8 is independently releasable

---

## Phase 11: User Story 9 - The manual and the package list the same jobs (Priority: P3)

**Goal**: `makePublicKey` is exported and copies only public fields. `verifyHSTokenWithSecretString` and `checkJwtFields` stay unexported.

**Independent Test**: RSA, EC, OKP, and AKP public keys verify and omit private fields. An octet key does not copy `k`. The package entry does not export the two internal jobs.

### Tests for User Story 9

- [x] T030 [US9] Cover the export and the field rules in `src/vendors/jwt/honest-contract.test.ts`

### Implementation for User Story 9

- [x] T031 [US9] Copy only defined public fields in `makePublicKey` in `src/vendors/jwks/jwks.ts` and export it from `src/index.ts`
- [x] T032 [US9] Remove the two internal jobs from `docs/api.md` and document `makePublicKey`

**Checkpoint**: User Story 9 is independently releasable

---

## Phase 12: User Story 10 - New tokens identify themselves as JWTs (Priority: P4)

**Goal**: Newly signed tokens set `typ: "JWT"` and omit non-standard `type`. Verification does not require `typ`.

**Independent Test**: HS, ES256, ES256K, and ML-DSA-65 signatures carry `typ: "JWT"` and no `type`. A token with no `typ`, and one with only the old `type`, still verifies.

### Tests for User Story 10

- [x] T033 [P] [US10] Cover `typ` on the four sign paths in `src/vendors/jwt/honest-contract.test.ts`
- [x] T034 [P] [US10] Expect the portable header to drop `type` in `src/vendors/jwt/portable-algorithms.test.ts`

### Implementation for User Story 10

- [x] T035 [US10] Set `typ: "JWT"` in `src/vendors/jwt/jwt-sign.ts` and `src/vendors/jwt/portable-algorithms.ts`
- [x] T036 [US10] Document that verification does not require `typ` in `docs/api.md`

**Checkpoint**: User Story 10 is independently releasable

---

## Phase 13: Polish

**Purpose**: The release gates named in the plan

- [x] T037 Run `bun run test-with-coverage`, `bun run lint`, and `bun run typecheck` from the repository root
- [x] T038 Record in `specs/004-honest-contract/research.md` that an empty `crit` list is verified outside `jose`, and that `RSA1_5` decrypt uses the runtime PKCS#1 v1.5 unwrap because `jose` 6 cannot

---

## Dependencies

- US1 depends on the foundational claim helpers
- US2 depends on the shared sign path and does not depend on US1
- US3 depends on the foundational header check and on US1's verify paths
- US4, US5, and US6 touch encryption and can follow US3
- US7 depends on the claim gate from US1
- US8, US9, and US10 do not depend on earlier stories beyond the foundational types

## Parallel opportunities

- T014 and T015 touch different test files
- T033 and T034 touch different test files

## Implementation strategy

Ship US1 first. Each later story stays releasable on its own. This list records the ten waves after they landed together, each green before the next.

## Notes

- Getting-started examples were not edited
- No new dependency and no `jose` upgrade
- `node:crypto` is imported only from inside the `RSA1_5` decrypt function
