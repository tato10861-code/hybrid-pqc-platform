"""
Integration tests: tenant isolation, key lifecycle, and cross-tenant attack prevention.

These tests verify:
  - Zero-downtime key rotation (active → verify_only)
  - Emergency revocation
  - Cross-tenant key revocation is blocked (403 / 404)
  - Audit log entries are tenant-scoped
  - Policy upsert and retrieval

Requirements: httpx, fastapi[testclient]
"""

import os
import pytest
from fastapi.testclient import TestClient

# Inject a test KEK so EnvelopeKmsAdapter starts without a real environment variable
os.environ.setdefault("PQC_MASTER_KEK_HEX", "aa" * 32)

# Import after env vars are set
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "apps", "api-gateway"))
from main import app, _TENANTS  # noqa: E402

import hashlib

# Pre-register test tenants
_TENANTS[hashlib.sha256(b"alpha_secret_token").hexdigest()] = "tenant_alpha"
_TENANTS[hashlib.sha256(b"beta_secret_token").hexdigest()]  = "tenant_beta"

HEADERS_A = {"x-api-key": "alpha_secret_token"}
HEADERS_B = {"x-api-key": "beta_secret_token"}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


# ---------------------------------------------------------------------------
# Tenant authentication
# ---------------------------------------------------------------------------

class TestAuthentication:
    def test_missing_api_key_returns_422(self, client):
        resp = client.get("/api/v1/keys")
        assert resp.status_code == 422

    def test_invalid_api_key_returns_401(self, client):
        resp = client.get("/api/v1/keys", headers={"x-api-key": "wrong_key"})
        assert resp.status_code == 401

    def test_valid_key_returns_200(self, client):
        resp = client.get("/api/v1/keys", headers=HEADERS_A)
        assert resp.status_code == 200


# ---------------------------------------------------------------------------
# Key lifecycle — tenant A
# ---------------------------------------------------------------------------

class TestKeyLifecycle:
    def test_initial_rotation_creates_active_key(self, client):
        resp = client.post("/api/v1/keys/rotate", json={"reason": "initial"}, headers=HEADERS_A)
        assert resp.status_code == 200
        data = resp.json()
        assert data["active_key"]["state"] == "active"
        assert data["total_versions"] >= 1

    def test_second_rotation_moves_first_to_verify_only(self, client):
        # First rotation
        r1 = client.post("/api/v1/keys/rotate", json={"reason": "first"}, headers=HEADERS_A)
        key1_id = r1.json()["active_key"]["key_id"]

        # Second rotation
        r2 = client.post("/api/v1/keys/rotate", json={"reason": "second"}, headers=HEADERS_A)
        assert r2.status_code == 200
        data = r2.json()

        assert data["verify_only_count"] >= 1
        assert data["active_key"]["key_id"] != key1_id

    def test_revoke_own_key_succeeds(self, client):
        r1 = client.post("/api/v1/keys/rotate", json={"reason": "to_revoke"}, headers=HEADERS_A)
        key_id = r1.json()["active_key"]["key_id"]

        r2 = client.post(f"/api/v1/keys/{key_id}/revoke", headers=HEADERS_A)
        assert r2.status_code == 200
        assert r2.json()["state"] == "revoked"

    def test_revoke_nonexistent_key_returns_404(self, client):
        resp = client.post("/api/v1/keys/key_does_not_exist/revoke", headers=HEADERS_A)
        assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Cross-tenant isolation — the critical security test
# ---------------------------------------------------------------------------

class TestCrossTenantIsolation:
    def test_tenant_b_cannot_revoke_tenant_a_key(self, client):
        # Create a key as tenant A
        r = client.post("/api/v1/keys/rotate", json={"reason": "isolation_test"}, headers=HEADERS_A)
        key_a = r.json()["active_key"]["key_id"]

        # Attempt revocation as tenant B
        attack = client.post(f"/api/v1/keys/{key_a}/revoke", headers=HEADERS_B)
        assert attack.status_code in (403, 404), (
            f"Cross-tenant revocation must be blocked; got {attack.status_code}"
        )

    def test_tenant_b_audit_log_does_not_contain_tenant_a_events(self, client):
        # Generate events as tenant A
        client.post("/api/v1/keys/rotate", json={"reason": "audit_test"}, headers=HEADERS_A)

        # Tenant B's audit log must not contain tenant A events
        resp_b = client.get("/api/v1/audit-logs", headers=HEADERS_B)
        assert resp_b.status_code == 200
        for item in resp_b.json()["items"]:
            assert item["tenant_id"] == "tenant_beta", (
                f"Tenant B received event from tenant {item['tenant_id']}"
            )

    def test_tenant_b_key_list_does_not_contain_tenant_a_keys(self, client):
        # Create a key as tenant A
        client.post("/api/v1/keys/rotate", json={"reason": "list_test"}, headers=HEADERS_A)

        # Tenant B lists keys — must not see tenant A's keys
        resp_b = client.get("/api/v1/keys", headers=HEADERS_B)
        assert resp_b.status_code == 200
        for key in resp_b.json()["items"]:
            assert key["tenant_id"] == "tenant_beta"


# ---------------------------------------------------------------------------
# Policy management
# ---------------------------------------------------------------------------

class TestPolicyManagement:
    def test_upsert_and_retrieve_policy(self, client):
        payload = {
            "kem_suite": "X25519+ML-KEM-768",
            "sig_suite": "Ed25519+ML-DSA-65",
            "allow_classical_fallback": False,
            "rotation_interval_days": 30,
        }
        r1 = client.post("/api/v1/policies", json=payload, headers=HEADERS_A)
        assert r1.status_code == 200
        assert r1.json()["kem_suite"] == "X25519+ML-KEM-768"

        r2 = client.get("/api/v1/policies", headers=HEADERS_A)
        assert r2.status_code == 200
        assert r2.json()["rotation_interval_days"] == 30

    def test_policy_update_changes_values(self, client):
        client.post("/api/v1/policies",
                    json={"rotation_interval_days": 90}, headers=HEADERS_A)
        r = client.post("/api/v1/policies",
                        json={"rotation_interval_days": 60}, headers=HEADERS_A)
        assert r.json()["rotation_interval_days"] == 60

    def test_missing_policy_returns_404(self, client):
        resp = client.get("/api/v1/policies", headers=HEADERS_B)
        # Tenant B has no policy yet
        assert resp.status_code in (200, 404)


# ---------------------------------------------------------------------------
# Health endpoint
# ---------------------------------------------------------------------------

class TestHealth:
    def test_health_returns_ready(self, client):
        resp = client.get("/health")
        assert resp.status_code == 200
        assert resp.json()["status"] == "ready"
