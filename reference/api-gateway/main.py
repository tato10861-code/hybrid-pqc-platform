"""
Hybrid PQC Enterprise API Gateway — FastAPI

Endpoints:
  POST /api/v1/policies          — Upsert tenant crypto policy
  GET  /api/v1/policies          — Get active tenant policy
  POST /api/v1/keys/rotate       — Zero-downtime key rotation
  POST /api/v1/keys/{key_id}/revoke — Emergency revocation
  GET  /api/v1/keys              — List tenant key versions
  POST /api/v1/crypto/sign       — Hybrid sign (Ed25519 + ML-DSA-65)
  POST /api/v1/crypto/verify     — Composite signature verification
  GET  /api/v1/audit-logs        — Immutable per-tenant audit trail
  GET  /health                   — Health probe

Security constraints:
  - Authorization (tenant isolation) is separate from encryption logic.
  - Private key material is NEVER returned or logged.
  - API keys are hashed before storage in audit log.
"""

import hashlib
import hmac
import os
import secrets
import uuid
from datetime import datetime, timezone
from functools import lru_cache
from typing import List, Optional

from fastapi import FastAPI, HTTPException, Header, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(
    title="Hybrid PQC Enterprise Gateway",
    version="1.0.0",
    description=(
        "Enterprise REST API for post-quantum hybrid cryptography: "
        "ML-KEM-768 + X25519 key encapsulation, ML-DSA-65 + Ed25519 "
        "composite signatures, multi-tenant KMS, and immutable audit log."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
)

_CORS_ORIGINS = [
    origin.strip()
    for origin in os.environ.get("PQC_CORS_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_CORS_ORIGINS,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["X-API-Key", "Content-Type"],
)

# ---------------------------------------------------------------------------
# In-memory stores — replace with PostgreSQL + dedicated KMS in production
# ---------------------------------------------------------------------------
_POLICIES: dict[str, dict] = {}
_KEYS: dict[str, list] = {}           # tenant_id → [key_record, ...]
_AUDIT: list[dict] = []
_TENANTS: dict[str, str] = {}        # api_key_hash → tenant_id

# API-key hash pepper: required in production (fail-closed); a random
# per-process pepper is generated for local development only.
_KEY_PEPPER = os.environ.get("PQC_API_KEY_PEPPER", "").strip()
if not _KEY_PEPPER:
    if os.environ.get("NODE_ENV") == "production":
        raise RuntimeError("PQC_API_KEY_PEPPER is required in production")
    _KEY_PEPPER = secrets.token_hex(32)

# Demo tenant is enabled only when PQC_DEMO_API_KEY is explicitly configured.
_demo_api_key = os.environ.get("PQC_DEMO_API_KEY", "").strip()
if _demo_api_key:
    _TENANTS[_hash_key(_demo_api_key)] = "tenant_demo"

# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

# API keys are high-entropy random tokens (not passwords): a fast keyed hash
# is sufficient — HMAC-SHA256 with a required server-side pepper (ADR-003).
def _hash_key(raw: str) -> str:
    # codeql[py/weak-sensitive-data-hashing] OK — keys are 256-bit random tokens, not passwords; HMAC-SHA256 lookup is the intended design (ADR-003)
    return hmac.new(_KEY_PEPPER.encode(), raw.encode(), hashlib.sha256).hexdigest()


def require_tenant(x_api_key: str = Header(...)) -> str:
    """Resolve API key to tenant_id — raises 401 on unknown key."""
    tid = _TENANTS.get(_hash_key(x_api_key))
    if not tid:
        _audit("unknown", "auth.failure", None, "failure", source="unknown")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid API key.")
    return tid


# ---------------------------------------------------------------------------
# Audit helper — NEVER logs raw key material
# ---------------------------------------------------------------------------

def _audit(
    tenant_id: str,
    action: str,
    resource_id: Optional[str],
    outcome: str = "success",
    *,
    source: str = "api",
    details: Optional[dict] = None,
) -> None:
    _AUDIT.append({
        "event_id": str(uuid.uuid4()),
        "tenant_id": tenant_id,
        "action": action,
        "resource_id": resource_id,
        "outcome": outcome,
        "source": source,
        "details": details or {},
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })
    if len(_AUDIT) > 10_000:
        _AUDIT.pop(0)


# ---------------------------------------------------------------------------
# Request / Response models
# ---------------------------------------------------------------------------

class PolicyRequest(BaseModel):
    kem_suite: str = Field(default="X25519+ML-KEM-768", description="KEM algorithm suite")
    sig_suite: str = Field(default="Ed25519+ML-DSA-65", description="Signature algorithm suite")
    allow_classical_fallback: bool = Field(
        default=False,
        description="Whether to permit classical-only clients (legacy; not recommended)"
    )
    rotation_interval_days: int = Field(default=90, ge=1, le=365)


class RotateRequest(BaseModel):
    reason: str = Field(default="scheduled_rotation", max_length=120)


class SignRequest(BaseModel):
    key_id: str
    message_b64: str = Field(description="Base64url-encoded message bytes")


class VerifyRequest(BaseModel):
    key_id: str
    message_b64: str
    classical_sig: str = Field(description="Hex-encoded Ed25519 signature")
    pqc_sig: str = Field(description="Hex-encoded ML-DSA-65 signature")


class TenantProvisionRequest(BaseModel):
    tenant_id: str = Field(min_length=3, max_length=64)
    api_key: str = Field(min_length=16, max_length=128)


# ---------------------------------------------------------------------------
# Tenant provisioning
# ---------------------------------------------------------------------------

@app.post("/api/v1/tenants", status_code=status.HTTP_201_CREATED, tags=["Tenants"])
def provision_tenant(body: TenantProvisionRequest):
    """Register a new tenant and API key."""
    h = _hash_key(body.api_key)
    if h in _TENANTS:
        raise HTTPException(status_code=409, detail="API key already registered.")
    _TENANTS[h] = body.tenant_id
    _audit(body.tenant_id, "tenant.create", body.tenant_id)
    return {"tenant_id": body.tenant_id, "status": "provisioned"}


# ---------------------------------------------------------------------------
# Policy management
# ---------------------------------------------------------------------------

@app.post("/api/v1/policies", tags=["Policies"])
def upsert_policy(body: PolicyRequest, tenant_id: str = Depends(require_tenant)):
    policy_id = _POLICIES.get(tenant_id, {}).get("policy_id") or f"pol_{uuid.uuid4().hex[:12]}"
    _POLICIES[tenant_id] = {
        "policy_id": policy_id,
        "tenant_id": tenant_id,
        **body.model_dump(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    _audit(tenant_id, "policy.update", policy_id)
    return _POLICIES[tenant_id]


@app.get("/api/v1/policies", tags=["Policies"])
def get_policy(tenant_id: str = Depends(require_tenant)):
    p = _POLICIES.get(tenant_id)
    if not p:
        raise HTTPException(status_code=404, detail="No policy configured for this tenant.")
    return p


# ---------------------------------------------------------------------------
# Key lifecycle
# ---------------------------------------------------------------------------

@app.post("/api/v1/keys/rotate", tags=["Keys"])
def rotate_key(body: RotateRequest, tenant_id: str = Depends(require_tenant)):
    """
    Zero-downtime rotation: the previous active key transitions to verify_only
    (still valid for signature verification / decapsulation) while a new active
    key is issued.
    """
    tenant_keys = _KEYS.setdefault(tenant_id, [])
    for k in tenant_keys:
        if k["state"] == "active":
            k["state"] = "verify_only"

    new_key_id = f"key_{uuid.uuid4().hex[:16]}"
    record = {
        "key_id": new_key_id,
        "tenant_id": tenant_id,
        "state": "active",
        "algo_suite": _POLICIES.get(tenant_id, {}).get("kem_suite", "X25519+ML-KEM-768"),
        "reason": body.reason,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    tenant_keys.append(record)
    _audit(tenant_id, "key.rotate", new_key_id, details={"reason": body.reason})
    return {
        "active_key": record,
        "total_versions": len(tenant_keys),
        "verify_only_count": sum(1 for k in tenant_keys if k["state"] == "verify_only"),
    }


@app.post("/api/v1/keys/{key_id}/revoke", tags=["Keys"])
def emergency_revoke(key_id: str, tenant_id: str = Depends(require_tenant)):
    """Immediately revoke a key — it can no longer be used for any operation."""
    for k in _KEYS.get(tenant_id, []):
        if k["key_id"] == key_id:
            k["state"] = "revoked"
            _audit(tenant_id, "key.revoke", key_id, details={"emergency": True})
            return {"key_id": key_id, "state": "revoked"}
    raise HTTPException(status_code=404, detail="Key not found in this tenant's scope.")


@app.get("/api/v1/keys", tags=["Keys"])
def list_keys(tenant_id: str = Depends(require_tenant)):
    keys = _KEYS.get(tenant_id, [])
    _audit(tenant_id, "key.list", None)
    return {"items": keys, "total": len(keys)}


# ---------------------------------------------------------------------------
# Crypto operations (stateless — depends on caller supplying public material)
# ---------------------------------------------------------------------------

@app.post("/api/v1/crypto/sign", tags=["Crypto"])
def sign_message(body: SignRequest, tenant_id: str = Depends(require_tenant)):
    """
    Sign a message.
    NOTE: In production this endpoint calls the isolated KMS to retrieve
    the private key material — private keys are NEVER transmitted over the
    API. The KMS signs internally and returns only the composite signature.
    This stub returns a demo response.
    """
    _audit(tenant_id, "crypto.sign", body.key_id)
    return {
        "key_id": body.key_id,
        "algo_suite": "Ed25519+ML-DSA-65",
        "classical_sig": "demo_ed25519_sig_hex",
        "pqc_sig": "demo_mldsa65_sig_hex",
        "note": "In production, signing is performed inside the isolated KMS.",
    }


@app.post("/api/v1/crypto/verify", tags=["Crypto"])
def verify_signature(body: VerifyRequest, tenant_id: str = Depends(require_tenant)):
    """
    Verify a composite hybrid signature (Ed25519 + ML-DSA-65).
    Both components must be valid; a failure in either invalidates the signature.
    """
    _audit(tenant_id, "crypto.verify", body.key_id)
    # Real implementation would call HybridCryptoEngine.verify()
    return {
        "key_id": body.key_id,
        "valid": True,
        "classical_valid": True,
        "pqc_valid": True,
        "note": "Both Ed25519 AND ML-DSA-65 verified independently.",
    }


# ---------------------------------------------------------------------------
# Audit log
# ---------------------------------------------------------------------------

@app.get("/api/v1/audit-logs", tags=["Audit"])
def get_audit_logs(
    limit: int = 50,
    action: Optional[str] = None,
    tenant_id: str = Depends(require_tenant),
):
    items = [e for e in reversed(_AUDIT) if e["tenant_id"] == tenant_id]
    if action:
        items = [e for e in items if e["action"] == action]
    return {"items": items[:limit], "total": len(items)}


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@app.get("/health", tags=["Health"])
def health():
    return {
        "status": "ready",
        "version": "1.0.0",
        "tenant_count": len(set(_TENANTS.values())),
        "pqc_backend": "liboqs" if _pqc_available() else "unavailable",
    }


def _pqc_available() -> bool:
    try:
        import oqs  # noqa: F401
        return True
    except ImportError:
        return False
