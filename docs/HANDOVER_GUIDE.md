# Handover Guide — Hybrid PQC Enterprise Platform

Original author & sole copyright holder: **tato10861-code** (Copyright (c) 2026).
All assets in this repository — source code, architecture, documentation, and
security design — were authored by the repository owner.

## For the Buyer / New Owner

This guide covers everything needed to take ownership of, run, and extend the platform.

---

## 1. What You Are Receiving

### Assets

| Asset | Description |
|-------|-------------|
| Full source code | Monorepo under MIT license (see `LICENSE.md`) |
| Python crypto engine | `reference/packages/crypto_core` — zero-dependency pure-Python wrapper around liboqs + cryptography |
| TypeScript crypto engine | `src/lib/crypto/` — `@noble/post-quantum` based, Vercel-compatible |
| FastAPI REST gateway | `reference/api-gateway/main.py` — 10 REST endpoints, multi-tenant |
| Next.js 16 dashboard | `src/` (root Next.js app) — 6-page admin dashboard, dark theme |
| Docker infrastructure | Multi-stage Dockerfiles, nginx reverse proxy, docker-compose |
| Test suite | 30+ unit tests, benchmark suite with performance gates |
| Documentation | Architecture, security model, API spec, this guide |
| Vercel deployment | Project `prj_VLXZ9hVu3G6Uokqi6a0E7D5xFzpt` on `team_C9bVcXcO2lnhudmkPThPSvZI` |
| GitHub repository | `tato10861-code/hybrid-pqc-platform` |

### What Is NOT Included

- Production database (uses in-memory stores by default; swap PostgreSQL)
- TLS certificates (configure at nginx or cloud load balancer layer)
- Production KMS (integrate AWS KMS, HashiCorp Vault, or similar)
- Monitoring/SIEM integration (hook points are documented)

---

## 2. Quickstart (One Command)

```bash
git clone https://github.com/tato10861-code/hybrid-pqc-platform.git
cd hybrid-pqc-platform
docker-compose up --build
```

Services:
- Web Dashboard: http://localhost:3000
- API Gateway: http://localhost:8000/docs (Swagger UI)
- Reverse Proxy: http://localhost:8080

Demo API key: set `PQC_DEMO_API_KEY` to enable the read-only demo tenant `tenant_demo`. No demo credential ships in the source or in release artifacts.

---

## 3. Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | API gateway URL for the dashboard |
| `MEMAUDIT_SEMANTIC_WEIGHT` | `0.65` | Semantic scoring weight |
| `MEMAUDIT_EMBED_BACKEND` | `tfidf` | Embedding backend (`tfidf` or `sentence_transformers`) |
| `NODE_ENV` | `development` | Node.js environment |
| `PYTHONUNBUFFERED` | `1` | Python stdout buffering |

---

## 4. Running Tests

```bash
# Install test dependencies
pip install -r reference/api-gateway/requirements.txt

# Run unit tests (requires liboqs)
pytest tests/unit/ -v

# Run benchmarks
python tests/benchmarks/benchmark_handshake.py
```

---

## 5. Production Upgrade Path

### Database

Replace the in-memory Python dicts in `reference/api-gateway/main.py` with:
- **PostgreSQL** via `asyncpg` or `SQLAlchemy 2.0` for `_TENANTS`, `_KEYS`, `_POLICIES`, `_AUDIT`
- **Redis** for `_AUDIT` with TTL-based retention

The Next.js API routes in `src/lib/kms/key-store.ts` and `src/lib/tenancy/index.ts` have comments showing the swap points for Neon PostgreSQL.

### KMS

The `private_material` dict returned by `HybridCryptoEngine.generate_hybrid_identity()` must be wrapped by a production KMS before storage. Recommended integrations:
- AWS KMS (envelope encryption with CMK)
- HashiCorp Vault (Transit secrets engine)
- Google Cloud KMS

### TLS

Add TLS termination at nginx:
```nginx
listen 443 ssl;
ssl_certificate     /etc/ssl/certs/server.crt;
ssl_certificate_key /etc/ssl/private/server.key;
# Consider PQC-hybrid TLS when NIST FIPS 140-3 PQC certificates become available
```

### Horizontal Scaling

The API Gateway is stateless (all state is in the external DB/KMS). Deploy multiple instances behind a load balancer. The Next.js dashboard uses Next.js standalone output for minimal container size.

---

## 6. Sale Models

### Option A: Full IP Transfer

Buyer receives all source code, documentation, and intellectual property. Seller retains no rights. One-time payment.

Deliverables:
- Complete git history (all branches, tags)
- Transfer of GitHub repository ownership
- Transfer of Vercel project ownership
- 30 days of post-transfer technical support

### Option B: Non-Exclusive Source License

Buyer receives a non-exclusive, perpetual license to use, modify, and deploy the platform. Seller may license to other buyers.

Deliverables:
- ZIP archive of full source code (clean `main` branch)
- Documentation package
- 2-week technical onboarding session

---

## 7. Handover Checklist

- [ ] Repository access transferred (GitHub organization or fork)
- [ ] Vercel project transferred (team settings → project transfer)
- [ ] Environment variables documented and handed over securely (not in git)
- [ ] Demo tenant credentials rotated
- [ ] Production database provisioned and schema migrated
- [ ] TLS certificates configured
- [ ] KMS integration configured and tested
- [ ] Monitoring / SIEM integration configured
- [ ] Team onboarded on the architecture (see `docs/ARCHITECTURE.md`)
- [ ] Test suite green in buyer's CI
- [ ] Benchmark report reviewed and accepted
- [ ] Security model reviewed (see `docs/SECURITY_MODEL.md`)
- [ ] SBOM license audit accepted (see `docs/SECURITY_MODEL.md` § SBOM)

---

## 8. Support & Contact

For technical questions during the handover period, refer to `docs/API_SPEC.md` and `docs/ARCHITECTURE.md`. The codebase is well-documented with inline comments explaining every non-obvious decision.
