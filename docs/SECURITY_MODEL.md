# Security Model — Hybrid PQC Enterprise Platform

## Threat Model

### Primary Threat: Harvest-Now-Decrypt-Later (HNDL)

Adversaries with access to network traffic may store encrypted sessions today, then decrypt them retrospectively once a cryptographically-relevant quantum computer (CRQC) is operational. NIST estimates CRQCs capable of breaking RSA-2048 and X25519 may emerge within 10–15 years.

**Mitigation:** The platform provides a versioned hybrid construction combining classical and post-quantum primitives. Its security claim depends on the final wire format, KDF binding, implementation review, and operational controls; this repository is not a validated cryptographic module.

### Secondary Threat: Algorithm Break

A theoretical break of one algorithm family (classical or PQC) renders data protected only by that algorithm vulnerable.

**Mitigation:** The design goal is resilience if one primitive family is weakened, but this property must not be treated as a formal combiner guarantee until the wire format, ciphertext binding, and cross-language test vectors are finalized and independently reviewed.

### Tertiary Threat: Insider / Lateral Movement

An attacker with partial system access may attempt to exfiltrate private key material.

**Mitigation:**
- Private keys are never returned or logged by any API endpoint
- API keys are stored as SHA-256 hashes; raw values are never persisted
- Multi-tenant isolation prevents cross-tenant data access
- The immutable audit log captures every key operation

---

## Security Invariants

These invariants are enforced architecturally and must not be violated:

| # | Invariant |
|---|-----------|
| 1 | **Private key material is never returned by any API endpoint.** `kmsRedactedView()` / `kmsGetKey()` strip all private fields before serialization. |
| 2 | **API keys are stored as SHA-256 hashes.** Raw API keys appear only in transit (HTTPS) and are discarded immediately after hashing. |
| 3 | **Encryption and authorization are separate concerns.** The auth layer (`withAuth()` / `require_tenant()`) runs before the crypto layer; they share no state. |
| 4 | **Both signature components must verify.** `hybridVerify()` / `HybridCryptoEngine.verify()` return `False` if *either* Ed25519 or ML-DSA-65 fails. |
| 5 | **No cryptographic primitive is implemented from scratch.** All primitives come from `@noble/post-quantum`, `@noble/curves`, `@noble/hashes` (TypeScript) or `liboqs-python`, `cryptography` (Python) — audited, well-maintained libraries. |
| 6 | **PQC key/signature size constraints are explicitly respected.** nginx buffers, payload limits, and documentation all account for ML-KEM-768 (1,184-byte public keys) and ML-DSA-65 (3,309-byte max signatures). |

---

## Cryptographic Standards Compliance

| Standard | Algorithm | Use |
|----------|-----------|-----|
| NIST FIPS 203 | ML-KEM-768 | Key encapsulation, security level 3 |
| NIST FIPS 204 | ML-DSA-65  | Digital signatures, security level 3 |
| RFC 7748     | X25519     | Classical DH (hybrid KEM) |
| RFC 8032     | Ed25519    | Classical signatures (hybrid sig) |
| RFC 5869     | HKDF-SHA256| KDF primitive used by the versioned internal construction; not an IETF combiner compliance claim |
| NIST SP 800-38D | AES-256-GCM | Envelope encryption for key wrapping |

---

## Key Lifecycle Security

### Generation

Keys are generated with OS-level CSPRNG (`os.urandom()` / `crypto.getRandomValues()`). No seeds, no deterministic generation outside tests.

### Storage

Private keys are **always** wrapped in an authenticated AES-256-GCM envelope before being written to the local metadata store. The envelope binds the ciphertext to `tenant_id` and `key_id` through AAD, preventing cross-tenant or cross-slot replay. The local demo uses a process-local KEK only outside production; production requires `PQC_MASTER_KEK_HEX` or an external KMS/HSM and fails closed when it is missing. The in-memory store is not a durable production KMS and must be replaced before handling customer keys.

### Rotation

Zero-downtime rotation proceeds as follows:
1. Old `active` key transitions to `verify_only`.
2. New `active` key is generated and recorded.
3. All new encapsulations / signatures use the new key.
4. Old key remains available for decapsulation / verification during the transition window.
5. After the configured window, the old key is retired or revoked.

### Revocation

An emergency revoke (`POST /api/v1/keys/{id}/revoke`) immediately marks the key as `revoked`. The audit log records the revocation event with a timestamp. Revoked keys cannot be used for any cryptographic operation.

---

## Audit Log

Every security-relevant event is recorded in the immutable audit log:

| Action | Logged on |
|--------|-----------|
| `auth.failure` | Invalid API key presented |
| `tenant.create` | New tenant provisioned |
| `key.rotate` | Key rotation (includes reason) |
| `key.revoke` | Emergency revocation |
| `key.list` | Key enumeration |
| `crypto.sign` | Signing operation |
| `crypto.verify` | Verification operation |
| `policy.update` | Crypto policy changed |

Log entries include: `event_id`, `tenant_id`, `action`, `resource_id`, `outcome`, `timestamp`. **Raw API keys are never stored in audit events** — only the action and its context.

---

## SBOM / Dependency Audit

All runtime dependencies are MIT, Apache-2.0, or BSD licensed:

| Package | License | Use |
|---------|---------|-----|
| `@noble/post-quantum` | MIT | ML-KEM-768, ML-DSA-65 (TypeScript) |
| `@noble/curves` | MIT | X25519, Ed25519 (TypeScript) |
| `@noble/hashes` | MIT | HKDF-SHA256 (TypeScript) |
| `next` | MIT | Web framework |
| `react` / `react-dom` | MIT | UI |
| `fastapi` | MIT | API framework |
| `uvicorn` | BSD | ASGI server |
| `pydantic` | MIT | Data validation |
| `cryptography` | Apache-2.0 / BSD | X25519, Ed25519, HKDF, AES-GCM (Python) |
| `liboqs-python` | MIT | ML-KEM-768, ML-DSA-65 (Python) |
| `liboqs` (C) | MIT | OQS reference implementation |
| `nginx` | BSD | Reverse proxy |

**No GPL or AGPL dependencies.** Safe for commercial sale and licensing.
