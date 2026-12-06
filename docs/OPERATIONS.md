# Operations Runbook — Hybrid PQC Platform

Scope: production operation of the TypeScript system of record
([ADR-001](adr/ADR-001-stack-unification.md)). For vulnerability handling see
[SECURITY.md](../SECURITY.md); for threat model see
[SECURITY_MODEL.md](SECURITY_MODEL.md).

## 1. Service Level Objectives

| Objective | Target | Rationale |
|---|---|---|
| API availability (encapsulate/sign/verify) | 99.5% monthly | PQC ops are on the data path for key material |
| Key management availability (create/rotate/revoke) | 99.9% monthly | lifecycle ops are lower-volume but critical |
| p95 latency — hybrid encapsulate | ≤ 250 ms | ML-KEM-768 encap is fast; HKDF negligible |
| p95 latency — hybrid sign | ≤ 400 ms | ML-DSA-65 sign dominates (≈ ms range) |
| Audit chain verification | weekly, + after any DB incident | detects tampering |
| Key rotation interval | per policy `rotation_interval_days` (default enforced) | limits blast radius |

Error budget policy: sustained >100% budget burn on key-management
availability freezes non-security feature work until restored.

## 2. KEK Management (highest-severity asset)

The KEK (`PQC_MASTER_KEK_HEX`, 32 bytes) seals every private key. Per
[ADR-003](adr/ADR-003-identity-and-key-material.md):

### 2.1 Provisioning

1. Generate on an air-gapped machine: `openssl rand -hex 32`.
2. Store in **two independent secure locations** (e.g. two different
   hardware-token protected vaults). Verify integrity by storing the
   SHA-256 of the KEK alongside (not the KEK itself).
3. Inject into the runtime as `PQC_MASTER_KEK_HEX`. Never commit, log, or
   place the KEK in the database.

### 2.2 Loss scenarios

| Scenario | Impact | Recovery |
|---|---|---|
| KEK lost, backup exists | none (if not destroyed in runtime) | restore from backup |
| KEK lost, no backup | **all sealed private keys permanently unrecoverable** | none — re-provision tenants and keys; this is why two backups are mandatory before first use |
| KEK compromised | attacker can unseal all keys | rotate KEK → re-seal all keys (below) |

### 2.3 KEK rotation / compromise response

1. Revoke API keys of affected tenants if compromise is confirmed.
2. Generate new KEK; deploy to runtime with both old and new KEK available
   briefly (old for read, new for write).
3. Re-wrap job: for each `pqc_keys` row, `openSecret(..., oldKek)` then
   `sealSecret(..., newKek)` with the same AAD; envelope version byte keeps
   this forward-compatible.
4. Purge the old KEK from all stores; rotate any credential that could have
   accessed it; audit the re-wrap (`key.rotate` per key).

## 3. Routine Operations

| Operation | Frequency | Command / location |
|---|---|---|
| Audit chain verification | weekly + post-incident | `auditVerifyChain()` (expose via admin route or run in a maintenance job) |
| Key rotation | per policy | `POST /api/v1/keys/rotate` |
| Backup | continuous (managed Neon) or daily dump | verify restore quarterly |
| SBOM / dependency audit | every CI run + weekly schedule | `.github/workflows/security.yml` |
| Review `auth.failure` / `rate_limit.exceeded` spikes | daily | audit-log API, `outcome='failure'` |
| Restore drill | quarterly | restore DB dump to scratch schema + verify chain + decrypt one sealed key |

## 4. Incident Response (summary)

1. **Detect** — audit-log anomalies (failure spikes, unknown tenants),
   Trivy/CodeQL alerts, chain verification failure.
2. **Contain** — revoke suspect API keys (`POST /keys/{id}/revoke`,
   terminal state), restrict `PQC_CORS_ORIGINS`, scale down exposed surface.
3. **Assess** — did sealed-key material or the KEK come into play? Chain
   broken? Use `auditVerifyChain` to bound the tampered window.
4. **Eradicate/Recover** — rotate KEK per §2.3 if key material is suspected;
   restore from backup if DB integrity is lost; verify chain after restore.
5. **Report** — follow the response targets in `SECURITY.md`; notify affected
   tenants; export the audit-log window as evidence.

## 5. Scaling Notes

- Per-tenant rate limiting is shared across instances via a Postgres upsert
  counter (`pqc_rate_limits`); move to a Redis-backed limiter if DB write
  load becomes a bottleneck.
- The audit hash chain assumes a serialized writer ([ADR-004](adr/ADR-004-audit-hash-chain.md));
  route audit writes through a single queue/worker at scale.
- PQC payloads are large (ML-DSA-65 sig ≤ 3,309 B; ML-KEM-768 ct 1,088 B):
  keep nginx buffers/payload caps sized as in `infra/reverse-proxy/nginx.conf`
  when fronting other proxies.

## 6. Deployment

### 6.1 Production Go-Live Environment Variables (Vercel or equivalent)

The application fails closed without these. Generate each value **locally**
(`openssl rand -hex 32`) and store a backup before uploading — never commit
them or paste them into chats/tickets.

| Variable | Purpose | Set via |
|---|---|---|
| `DATABASE_URL` | Postgres (Neon) connection string | Vercel env → Production |
| `PQC_MASTER_KEK_HEX` | Root KEK sealing all private keys (`openssl rand -hex 32`) | Vercel env → Production |
| `PQC_API_KEY_PEPPER` | API-key HMAC pepper (`openssl rand -hex 32`) | Vercel env → Production |
| `PROVISIONING_SECRET` | Bearer for `POST /api/v1/tenants` (`openssl rand -hex 32`) | Vercel env → Production |
| `NODE_ENV` | must be `production` for fail-closed checks | automatic on Vercel |

#### 6.1.1 Secret inventory — where each credential lives

| Credential | Where it is stored | Loss impact | Rotate via |
|---|---|---|---|
| `PQC_MASTER_KEK_HEX` | Vercel env + ≥2 independent offline backups | **Unrecoverable sealed keys** if lost with no backup | Rotate + re-seal all keys (ADR-003) |
| `PQC_API_KEY_PEPPER` | Vercel env + offline backup | API-key lookups impossible (fail-closed) | Rotate + re-hash all tenant API keys |
| `PROVISIONING_SECRET` | Vercel env + offline backup | Tenant provisioning blocked (fail-closed, by design) | `vercel env add` + redeploy |
| `DATABASE_URL` | Vercel env + Neon console | Database unreachable | Neon dashboard |
| Tenant `api_key` (`pqc_live_…`) | **Shown once** in the `POST /api/v1/tenants` response — nowhere else | Tenant loses access; re-provision or rotate | Provisioning API |

Secrets must never be committed to the repository — CI enforces this with
gitleaks. If a secret was ever exposed, treat it as compromised: rotate it
immediately and audit the affected window.

Vercel CLI example (run locally, from the repo root):

```bash
openssl rand -hex 32   # repeat per secret; back each up first
vercel env add PQC_MASTER_KEK_HEX production
vercel env add PQC_API_KEY_PEPPER production
vercel env add PROVISIONING_SECRET production
vercel env add DATABASE_URL production
vercel --prod --force   # redeploy so the new env vars take effect
```

Full lifecycle smoke test after deploy (production):

```bash
source ~/.pqc-secrets/backup.env   # local secret backup (never commit)
BASE=https://hybrid-pqc-platform.vercel.app
# 1. provision a writable tenant (returns the tenant's api_key — store it,
#    it is shown only once)
curl -s -X POST $BASE/api/v1/tenants \
  -H "x-provisioning-secret: $PROVISIONING_SECRET" \
  -H "content-type: application/json" -d '{"name":"Acme Corp"}'
# 2. create a KEM key
TENANT_KEY="<api_key from step 1>"
curl -s -X POST $BASE/api/v1/keys \
  -H "x-api-key: $TENANT_KEY" -H "content-type: application/json" \
  -d '{"key_type":"kem","algo_suite":"hybrid-kem-x25519-mlkem768"}'
# 3. encapsulate / sign+verify / 4. read the audit log
#    — all with the tenant api_key in the x-api-key header
```

A missing `PROVISIONING_SECRET` makes `POST /api/v1/tenants` return 403
(FORBIDDEN) — this is by design: provisioning is impossible without it.

### 6.1.2 Scheduled key rotation

Rotation policy lives per tenant (`pqc_policies.rotation_interval_days`,
default 90 via the policy API). Enforcement is a two-step design:

1. `GET /api/v1/keys/rotation-due` — lists active keys that are expired or
   older than the policy interval (read-only, safe for dashboards).
2. `POST /api/v1/keys/rotation-sweep` — executes rotation for due keys
   (bounded at 25 per call, audited as `key.rotate` with
   `trigger: scheduled_sweep`), zero-downtime semantics per key.

Schedule the sweep with any external cron/queue holding the tenant API key:

```bash
# crontab example — every hour, per tenant
0 * * * * curl -s -X POST $BASE/api/v1/keys/rotation-sweep \
  -H "x-api-key: $TENANT_KEY" >/dev/null
```

Read-only tenants receive 403 `READ_ONLY_TENANT` from the sweep, by design.

### 6.2 Deploy mechanics

- `docker-compose up --build` with `.env` from `.env.example` (set
  `PQC_MASTER_KEK_HEX`; optionally `PQC_DEMO_API_KEY`).
- Migrations run automatically on first DB connection (`src/lib/db.ts`,
  idempotent `CREATE TABLE IF NOT EXISTS` + `ADD COLUMN IF NOT EXISTS`).
- Health endpoints: `/api/health` (Next.js), `/health` (FastAPI reference).
- CI gates before deploy: Next.js build + typecheck + lint, unit + store
  integration tests, npm/pip audit, CodeQL, Trivy, SBOM.
