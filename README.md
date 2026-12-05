# Hybrid PQC Enterprise Platform

**Enterprise-grade post-quantum cryptography as a service.**  
NIST FIPS 203 (ML-KEM-768) + FIPS 204 (ML-DSA-65) over classical X25519 / Ed25519 — an evaluation-grade foundation for staged enterprise hardening.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE.md)
[![NIST FIPS 203](https://img.shields.io/badge/NIST-FIPS%20203-green)](https://csrc.nist.gov/pubs/fips/203/final)
[![NIST FIPS 204](https://img.shields.io/badge/NIST-FIPS%20204-green)](https://csrc.nist.gov/pubs/fips/204/final)
[![Security Level](https://img.shields.io/badge/Security%20Level-3-orange)](docs/SECURITY_MODEL.md)
[![CI](https://github.com/tato10861-code/hybrid-pqc-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/tato10861-code/hybrid-pqc-platform/actions/workflows/ci.yml)
[![Release](https://github.com/tato10861-code/hybrid-pqc-platform/actions/workflows/release.yml/badge.svg)](https://github.com/tato10861-code/hybrid-pqc-platform/actions/workflows/release.yml)
[![Deployments](https://img.shields.io/github/deployments/tato10861-code/hybrid-pqc-platform/production?label=production&logo=vercel)](https://hybrid-pqc-platform.vercel.app)
[![Docker](https://img.shields.io/badge/ghcr.io-web--dashboard-blue?logo=docker)](https://github.com/tato10861-code/hybrid-pqc-platform/pkgs/container/hybrid-pqc-platform%2Fweb-dashboard)

---

## Why This Platform

The **Harvest-Now-Decrypt-Later (HNDL)** threat is real: adversaries with access to network traffic may store encrypted sessions today and decrypt them once a cryptographically-relevant quantum computer is available. NIST standardized post-quantum algorithms in 2024; migration timelines for long-lived secrets are **now**.

This platform provides a hybrid cryptographic foundation for controlled evaluation and staged production hardening. Primitive usage is aligned with the FIPS 203/204 algorithm specifications; this repository is not a FIPS 140-3 validated module.

---

## Quickstart

```bash
git clone https://github.com/tato10861-code/hybrid-pqc-platform.git
cd hybrid-pqc-platform
cp .env.example .env
# Set PQC_MASTER_KEK_HEX, PROVISIONING_SECRET, and DATABASE_URL in .env before starting.
docker-compose up --build
```

| Service | URL | Description |
|---------|-----|-------------|
| Web Dashboard | http://localhost:8080 | Admin dashboard — keys, audit log, telemetry |
| API Gateway | http://localhost:8080/docs | FastAPI Swagger UI through the reverse proxy |
| Internal services | private Docker network | Not exposed directly to the host |

**Development demo API key:** `pqc_live_demo_key_readonly_1234` (tenant `tenant_demo`, read-only). Replace it and use durable secret storage before any non-local deployment.

---

## Architecture

```
+-------------+    +------------------------+    +----------------------+
|  Next.js 16 |    |  FastAPI API Gateway    |    |  packages/           |
|  Dashboard  |<-->|  Multi-tenant REST API  |<-->|  crypto_core/        |
|  (React)    |    |  Policy / KMS / Audit   |    |  kms_adapter/        |
+-------------+    +------------------------+    +----------------------+
       ^                       ^
       +-------- nginx ---------+
           (PQC-tuned buffers)
```

**Full architecture:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)

---

## Cryptographic Design

### Key Encapsulation: X25519 + ML-KEM-768

```
Shared Secret = HKDF-SHA256(
  ss_x25519 || ss_mlkem768 || ephem_pub_x25519 || pqc_kem_pub,
  info = "hybrid-kem-v1"
)
```

The repository defines a versioned internal hybrid construction. It should not be described as an IETF-compliant combiner until the documented ciphertext-binding wire format and cross-language vectors are finalized and verified.

### Digital Signatures: Ed25519 + ML-DSA-65

Both signatures are computed independently. Verification requires **both** to pass. A failure in either component invalidates the composite signature.

### Key Size Awareness

PQC keys and signatures are significantly larger than classical equivalents:

| Artifact | Classical | PQC (ML-KEM-768 / ML-DSA-65) |
|----------|-----------|-------------------------------|
| Public key | 32 bytes (X25519/Ed25519) | 1,184 / 1,952 bytes |
| Ciphertext / Signature | 32 / 64 bytes | 1,088 / up to 3,309 bytes |

nginx buffer limits, payload caps, and documentation are configured accordingly.

---

## Repository Layout

```
hybrid-pqc-platform/
├── apps/
│   ├── web-dashboard/      # Next.js 16 admin dashboard
│   └── api-gateway/        # FastAPI backend (main.py, models.py)
├── packages/
│   ├── crypto_core/        # Python hybrid crypto engine
│   └── kms_adapter/        # Envelope encryption key store
├── infra/
│   ├── docker/             # Multi-stage Dockerfiles (liboqs from source)
│   └── reverse-proxy/      # nginx config (PQC-tuned)
├── tests/
│   ├── unit/               # pytest unit tests (30+ cases)
│   ├── integration/        # Tenant isolation + lifecycle tests
│   └── benchmarks/         # Latency / payload overhead reports
├── docs/
│   ├── ARCHITECTURE.md     # System design and component diagram
│   ├── SECURITY_MODEL.md   # Threat model, invariants, SBOM
│   ├── API_SPEC.md         # Full REST API reference
│   └── HANDOVER_GUIDE.md   # Commercial readiness checklist
├── src/                    # Next.js App Router + TypeScript crypto
│   └── lib/crypto/         # @noble/post-quantum hybrid KEM/sig
├── docker-compose.yml
├── LICENSE.md              # MIT (no GPL/AGPL dependencies)
└── README.md
```

---

## Running Tests

```bash
# Install dependencies
pip install -r apps/api-gateway/requirements.txt

# Unit tests (require liboqs-python)
pytest tests/unit/ -v

# Integration tests
pytest tests/integration/ -v

# Benchmark suite
python tests/benchmarks/benchmark_pqc.py
python tests/benchmarks/benchmark_handshake.py
```

---

## Security Properties

| Property | Implementation |
|----------|---------------|
| No algorithm implemented from scratch | `@noble/*` (TS), `liboqs-python` + `cryptography` (Python) |
| Encryption != Authorization | Separate layers, no shared state |
| Private keys never in API responses | `kmsRedactedView()` strips all private fields |
| API keys hashed, never stored raw | SHA-256 before any persistence or logging |
| Audit trail | Append-only Neon PostgreSQL storage when `DATABASE_URL` is configured |
| PQC size constraints respected | nginx buffers, payload limits all configured |

**Full security model:** [`docs/SECURITY_MODEL.md`](docs/SECURITY_MODEL.md)

---

## Commercial Use

This platform is available under two licensing models:

- **Full IP Transfer** — complete source code, documentation, and IP ownership transfer.
- **Non-Exclusive Source License** — perpetual, sublicensable license to use, modify, and deploy.

All dependencies are MIT, Apache-2.0, or BSD licensed. No GPL or AGPL components.

**Handover guide:** [`docs/HANDOVER_GUIDE.md`](docs/HANDOVER_GUIDE.md)

---

## Multilingual Support

- **Primary language:** English (all code, comments, documentation, API)
- **Dashboard UI:** Internationalization-ready (Next.js i18n)
- **API responses:** UTF-8 / JSON — locale-agnostic
- **Audit log:** ISO 8601 timestamps, UTC

---

## References

- [NIST FIPS 203 — ML-KEM](https://csrc.nist.gov/pubs/fips/203/final)
- [NIST FIPS 204 — ML-DSA](https://csrc.nist.gov/pubs/fips/204/final)
- [IETF draft-ounsworth-cfrg-kem-combiners](https://datatracker.ietf.org/doc/draft-ounsworth-cfrg-kem-combiners/)
- [Open Quantum Safe — liboqs](https://openquantumsafe.org/)
- [noble-post-quantum](https://github.com/paulmillr/noble-post-quantum)
