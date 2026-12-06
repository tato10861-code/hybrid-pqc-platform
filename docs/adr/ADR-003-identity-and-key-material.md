# ADR-003: Identity, Key Material Protection, and KEK Lifecycle

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The API has no interactive users; principals are tenants identified by API
keys. Long-term PQC private keys must be stored server-side and protected at
rest. A root key (KEK) is required for envelope encryption.

## Decision

### Identity and authentication

- Tenants authenticate with a bearer API key (`pqc_live_` + 16 random bytes).
- **Only a keyed digest of the key is persisted**: HMAC-SHA256 with an
  optional server-side pepper (`PQC_API_KEY_PEPPER`). API keys are
  high-entropy random tokens (not passwords), so a fast hash is acceptable —
  the HMAC pepper additionally defeats offline hash-table attacks after a
  database leak. Raw keys are never stored, logged, or returned.
  **Pre-1.0 breaking change:** earlier builds stored unsalted SHA-256 digests;
  switching the pepper invalidates stored hashes, which is acceptable before
  any production tenant exists.
- Every audit event records only a truncated digest of the actor key.
- The demo tenant requires explicit `PQC_DEMO_API_KEY` configuration; no demo
  credential ships in source or artifacts.

### Key material at rest

- Hybrid private keys are serialized (base64url) and sealed with
  **AES-256-GCM** (`src/lib/kms/envelope.ts`):
  - 96-bit random nonce per seal, 128-bit tag.
  - **AAD binds the ciphertext to `tenant_id:key_id`** — a sealed blob moved
    between tenants or key ids fails authentication (cryptographic
    tenant isolation at rest, independent of query filters).
  - Envelope version byte (`0x01`) enables future re-wraps.
- Sealed private keys are never returned by the API (`kmsRedactedView`).

### KEK lifecycle

- Production KEK is provided via `PQC_MASTER_KEK_HEX` (32 bytes, hex).
  The application **fails closed** if it is missing in production.
- Dev-only: a random per-process KEK is generated when `NODE_ENV !==
  "production"` and no KEK is set.
- **KEK backup is a mandatory operational control** (see
  `docs/OPERATIONS.md`): loss of the KEK makes every sealed key unrecoverable.
  There is no recovery path by design (no escrow key in code).
- Roadmap (supersedes this ADR when done): move the KEK root into an external
  KMS/HSM (AWS KMS, Vault Transit, CloudHSM) with envelope hierarchy
  `root-KEK (KMS) → per-tenant DEK → sealed private keys`.

## Consequences

- Compromise of the DB alone (without the KEK) does not expose private keys.
- KEK compromise exposes all sealed keys — hence the external KMS roadmap and
  the mandatory backup procedure.
- Rotation of the KEK requires re-sealing all `encrypted_private_key` values
  (a re-wrap job must read with old KEK and write with new; schema supports
  versioned envelopes for this).
