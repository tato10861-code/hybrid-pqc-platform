# API Specification — Hybrid PQC Enterprise Platform

**Version:** 1.0.0  
**Base URL:** `https://your-domain.com` (production) | `http://localhost:8080` (local Compose proxy)
**Authentication:** `X-API-Key: pqc_live_<key>` header on all `/api/v1/*` endpoints

---

## Authentication

All protected `/api/v1/` endpoints require an `X-API-Key` header. Tenant keys are provisioned by an operator via `POST /api/v1/tenants` using the server-side provisioning secret.

**Development demo key:** `pqc_live_demo_key_readonly_1234` (tenant: `tenant_demo`). Never use it outside local/demo environments.

| HTTP Status | Meaning |
|-------------|---------|
| `401` | Missing or invalid API key |
| `403` | Key exists but tenant mismatch |
| `422` | Validation error (see `detail`) |
| `429` | Rate limit exceeded (100 req/min default) |
| `500` | Internal server error |

---

## Endpoints

### Tenant Provisioning

#### `POST /api/v1/tenants`

Register a new tenant and generate an API key. This operator-only endpoint requires the `X-Provisioning-Secret` header and does not accept a caller-supplied API key.

**Required header:** `X-Provisioning-Secret: <PROVISIONING_SECRET>`

**Request:**
```json
{
  "name": "my-org"
}
```

**Response `201 Created`:**
```json
{
  "tenant_id": "tenant_<id>",
  "name": "my-org",
  "api_key": "pqc_live_<random-value>",
  "status": "provisioned"
}
```

The generated API key is returned once. Store it in a secrets manager; the service stores only its SHA-256 lookup hash.

---

### Crypto Policy

#### `POST /api/v1/policies`

Upsert (create or replace) the crypto policy for the authenticated tenant.

**Request:**
```json
{
  "kem_suite": "X25519+ML-KEM-768",
  "sig_suite": "Ed25519+ML-DSA-65",
  "allow_classical_fallback": false,
  "rotation_interval_days": 90
}
```

**Response `200 OK`:**
```json
{
  "policy_id": "pol_a1b2c3d4e5f6",
  "tenant_id": "my-org",
  "kem_suite": "X25519+ML-KEM-768",
  "sig_suite": "Ed25519+ML-DSA-65",
  "allow_classical_fallback": false,
  "rotation_interval_days": 90,
  "updated_at": "2026-01-15T09:30:00Z"
}
```

#### `GET /api/v1/policies`

Retrieve the active crypto policy.

---

### Key Management

#### `GET /api/v1/keys`

List all key versions for the authenticated tenant.

**Response `200 OK`:**
```json
{
  "items": [
    {
      "key_id": "key_1234567890abcdef",
      "tenant_id": "my-org",
      "state": "active",
      "algo_suite": "X25519+ML-KEM-768",
      "created_at": "2026-01-15T09:00:00Z"
    }
  ],
  "total": 1
}
```

#### `POST /api/v1/keys/rotate`

Zero-downtime key rotation. The current `active` key transitions to `verify_only`; a new `active` key is issued.

**Request:**
```json
{
  "reason": "scheduled_rotation"
}
```

**Response `200 OK`:**
```json
{
  "active_key": {
    "key_id": "key_newkey123456",
    "state": "active",
    "algo_suite": "X25519+ML-KEM-768",
    "created_at": "2026-01-15T10:00:00Z"
  },
  "total_versions": 2,
  "verify_only_count": 1
}
```

#### `POST /api/v1/keys/{key_id}/revoke`

Emergency revocation. Immediately marks the key as `revoked` — unusable for any operation.

**Response `200 OK`:**
```json
{
  "key_id": "key_1234567890abcdef",
  "state": "revoked"
}
```

---

### Cryptographic Operations

#### `POST /api/v1/crypto/sign`

Sign a message using the composite hybrid signature (Ed25519 + ML-DSA-65). Both signatures are computed independently; both are required for verification.

**Request:**
```json
{
  "key_id": "key_1234567890abcdef",
  "message_b64": "<base64url-encoded message bytes>"
}
```

**Response `200 OK`:**
```json
{
  "key_id": "key_1234567890abcdef",
  "algo_suite": "Ed25519+ML-DSA-65",
  "classical_sig": "<hex-encoded Ed25519 signature, 64 bytes>",
  "pqc_sig": "<hex-encoded ML-DSA-65 signature, up to 3,309 bytes>"
}
```

> **Security note:** In production, the private key never leaves the KMS. The KMS signs internally and returns only the composite signature.

#### `POST /api/v1/crypto/verify`

Verify a composite hybrid signature. **Both** Ed25519 and ML-DSA-65 must be valid.

**Request:**
```json
{
  "key_id": "key_1234567890abcdef",
  "message_b64": "<base64url-encoded message bytes>",
  "classical_sig": "<hex-encoded Ed25519 signature>",
  "pqc_sig": "<hex-encoded ML-DSA-65 signature>"
}
```

**Response `200 OK`:**
```json
{
  "key_id": "key_1234567890abcdef",
  "valid": true,
  "classical_valid": true,
  "pqc_valid": true
}
```

---

### Audit Log

#### `GET /api/v1/audit-logs`

Retrieve the immutable audit log for the authenticated tenant.

**Query parameters:** `limit` (default: 50), `action` (filter by action name)

**Response `200 OK`:**
```json
{
  "items": [
    {
      "event_id": "evt_...",
      "tenant_id": "my-org",
      "action": "key.rotate",
      "resource_id": "key_newkey123456",
      "outcome": "success",
      "timestamp": "2026-01-15T10:00:00Z"
    }
  ],
  "total": 1
}
```

**Logged actions:** `auth.failure`, `tenant.create`, `key.rotate`, `key.revoke`, `key.list`, `crypto.sign`, `crypto.verify`, `policy.update`

---

### Health

#### `GET /health`

No authentication required.

**Response `200 OK`:**
```json
{
  "status": "ready",
  "version": "1.0.0",
  "tenant_count": 3,
  "pqc_backend": "liboqs"
}
```

---

## Key Size Reference

| Artifact | Size (bytes) | NIST Specification |
|----------|-------------|--------------------|
| ML-KEM-768 public key | 1,184 | FIPS 203 §7 |
| ML-KEM-768 ciphertext | 1,088 | FIPS 203 §7 |
| ML-DSA-65 public key | 1,952 | FIPS 204 §6 |
| ML-DSA-65 signature | ≤3,309 | FIPS 204 §6 |
| X25519 public key | 32 | RFC 7748 |
| Ed25519 signature | 64 | RFC 8032 |
| Shared secret | 32 | HKDF-SHA256 output |

> **Important:** nginx and any HTTP proxies must be configured for large header buffers to accommodate PQC key material in custom HTTP headers. See `infra/reverse-proxy/nginx.conf`.
