# ADR-001: Stack Unification — TypeScript/Next.js Is the System of Record

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Platform maintainers

## Context

The repository contained two parallel, disconnected API implementations of
the same domain (tenants, keys, policies, audit, crypto operations) —
originally under `apps/` and `packages/`, later moved under `reference/`:

1. **TypeScript stack** — Next.js 16 App Router (`src/app/api/v1/*`) with
   server modules in `src/lib/` (KMS envelope encryption, key store on
   PostgreSQL/Neon, tenancy, rate limiting, audit hash chain). Fully tested
   (`tests/web`, `tests/integration` with a real PostgreSQL), persisted, and
   covered by the primary CI pipeline.
2. **Python stack** — FastAPI gateway (`reference/api-gateway`) over
   `packages/crypto_core` + `packages/kms_adapter`, backed by **in-memory
   stores** only, plus its own pytest suites and liboqs-based engine.

This duplication was undocumented and created real risks: two auth models,
two audit implementations, and two crypto engines that could silently drift.

## Decision

- The **TypeScript stack is the production system of record**. All API
  contracts, persistence, KMS behavior, and audit semantics are defined there.
- The **Python stack is demoted to a Reference Implementation** with two
  explicit purposes:
  1. **Interop/evaluation harness** for `liboqs` (ML-KEM-768 / ML-DSA-65)
     against the same wire formats — useful for cross-implementation test
     vectors and benchmarking.
  2. **Independent re-derivation** of the cryptographic constructions
     (a second implementation is a classical defense against
     spec-misreading bugs).
- The Python stack **must never be deployed as a production API** until it is
  lifted to parity (persistent KMS store, audit chain, rate limiting) — and
  any such parity work is out of scope until this ADR is superseded.
- The Python stack (gateway, packages, and the reserved `web-dashboard`
  manifest stub) lives under **`reference/`** — a directory name that makes
  the non-deployment status unambiguous. The real dashboard lives in the
  root Next.js application (`src/`). CI paths, Dockerfile COPY paths, and
  test `sys.path` entries were updated accordingly.

## Consequences

- `docs/ARCHITECTURE.md` is corrected to describe the true layout and the
  role split.
- Wire-format compatibility between the two engines is maintained through
  shared serialization rules documented in `docs/API_SPEC.md`; any change to
  the hybrid formats requires updating both engines and their test vectors.
- CI keeps running both test suites; the Python suite acts as a
  cross-implementation oracle rather than a deployment candidate.
