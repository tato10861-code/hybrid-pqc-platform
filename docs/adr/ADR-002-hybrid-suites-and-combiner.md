# ADR-002: Hybrid Cryptographic Suites and Combiner

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The platform must protect long-lived secrets against
Harvest-Now-Decrypt-Later (HNDL) attacks while remaining secure against
classical adversaries today. Pure PQC deployments carry young-algorithm risk
(ML-KEM/ML-DSA are standardized but not yet as battle-tested as ECC);
pure classical deployments carry quantum risk.

## Decision

- **KEM:** `X25519 + ML-KEM-768` (RFC 7748 + NIST FIPS 203).
- **Signatures:** `Ed25519 + ML-DSA-65` (RFC 8032 + NIST FIPS 204).
- **KEM combiner:** `HKDF-SHA256(ss_x25519 || ss_mlkem || ek_x25519 || ek_mlkem, info="hybrid-kem-v1")`
  per IETF `draft-ounsworth-cfrg-kem-combiners`. Both shared secrets **and
  both public keys** are bound into the KDF input, preventing
  unknown-key-share and binding attacks.
- **Composite signatures:** both algorithms sign the same message
  independently; verification requires **both** to pass (strict
  AND-composition — an attacker must break both).
- **No homegrown primitives.** All algorithms come from audited libraries:
  `@noble/*` (TypeScript), `liboqs-python` + `cryptography` (Python).

## Alternatives Considered

- **X25519+ML-KEM-768 only (no hybrid):** rejected — single-algorithm risk.
- **XWing (IETF draft-connolly-cfrg-xwing-kem):** cryptographically
  equivalent goal, but at decision time support in the chosen audited
  libraries was less mature than the explicit combiner; revisit when XWing
  reaches RFC and `@noble` ships a stable API (tracked as future ADR).
- **OR-composition of signatures:** rejected — weakens to the security of
  the weaker algorithm.

## Consequences

- Message overhead is significant (ML-KEM-768 ct 1,088 B; ML-DSA-65 sig
  ≤ 3,309 B). Proxies, buffers, and payload limits are sized accordingly
  (`infra/reverse-proxy/nginx.conf`).
- Security holds if **either** algorithm remains unbroken.
- The `info` label `"hybrid-kem-v1"` is a domain-separation constant; any
  construction change must bump the label and the envelope version byte.

## Interoperability Contract

The byte-level contract is implemented by
`combineHybridKemSharedSecrets()` in TypeScript and
`combine_hybrid_kem_shared_secrets()` in the Python reference engine. The
deterministic vector in
[`test-vectors/hybrid-kem-combiner-v1.json`](../../test-vectors/hybrid-kem-combiner-v1.json)
is executed in both languages on every CI run. This prevents silent drift in
IKM ordering, public-key context binding, label versioning, or output length.
