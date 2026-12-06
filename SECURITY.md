# Security Policy

## Supported Versions

| Version | Supported          |
|---------|--------------------|
| main    | :white_check_mark: |
| < 1.0   | :x:                |

## Reporting a Vulnerability

**Do NOT open a public GitHub issue for security vulnerabilities.**

1. Use GitHub's private vulnerability reporting:
   `Security` tab → `Report a vulnerability`, or
2. Contact the maintainer directly through the email listed on the repository profile.

Include:

- Affected component (`packages/crypto_core`, `src/lib/kms`, `apps/api-gateway`, `infra/`, …)
- Reproduction steps or proof of concept
- Impact assessment (confidentiality / integrity / availability)
- Any suggested remediation

## Response Targets

| Severity | Initial response | Fix target    |
|----------|------------------|---------------|
| Critical | 48 hours         | 7 days        |
| High     | 72 hours         | 14 days       |
| Medium   | 7 days           | 30 days       |
| Low      | 14 days          | Best effort   |

## Scope

In scope:

- All cryptographic code (`src/lib/crypto`, `packages/crypto_core`)
- Key management and envelope encryption (`src/lib/kms`, `packages/kms_adapter`)
- Authentication, tenancy, rate limiting, and audit logging
- API routes in `src/app/api` and `apps/api-gateway`
- Container and proxy configuration in `infra/`

Out of scope:

- Volumetric denial-of-service against demo deployments
- Social engineering
- Findings requiring a compromised host or tenant credentials

## Security Controls Overview

- Hybrid PQC: X25519 + ML-KEM-768 (FIPS 203), Ed25519 + ML-DSA-65 (FIPS 204)
- No cryptographic primitives implemented in-house; only audited libraries
- Private keys sealed at rest with AES-256-GCM, AAD-bound to `tenant:key`
- API keys stored as SHA-256 digests only
- Tamper-evident audit log (SHA-256 hash chain)
- CI: CodeQL SAST, gitleaks, Trivy (vuln/misconfig/secret), npm audit, pip-audit, SBOM (CycloneDX)

See [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md) for the full threat model.

## Known Limitations

- The audit hash chain assumes a single serialized writer; concurrent writers can fork the chain. Enforce single-writer semantics (or adopt a Merkle-tree design) before relying on it in high-throughput production.
- Per-tenant rate limiting uses a shared Postgres counter (upsert); a Redis-backed limiter is an option if the DB write load becomes a bottleneck.
- liboqs is not FIPS 140-3 validated. For FIPS-required environments, use a FIPS-validated PQC module.
