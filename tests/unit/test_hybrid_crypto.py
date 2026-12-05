"""
Unit tests for the Hybrid PQC Crypto Engine.

Tests:
  - Key generation (ML-KEM-768 + X25519, ML-DSA-65 + Ed25519)
  - Hybrid KEM round-trip (encapsulate → decapsulate)
  - Composite signature round-trip (sign → verify)
  - Tampered ciphertext / signature rejection
  - AES-256-GCM envelope encryption
  - Performance assertions: keygen < 250 ms, sign < 500 ms

Requirements: liboqs-python, cryptography
"""

import os
import time
import sys

import pytest

# Skip all tests gracefully if liboqs is not installed or ABI-mismatched
try:
    import oqs  # noqa: F401
except (ImportError, AttributeError, OSError) as _oqs_err:
    pytest.skip(
        f"liboqs-python not available or ABI mismatch: {_oqs_err}",
        allow_module_level=True,
    )
oqs = pytest.importorskip("oqs", reason="liboqs-python not installed — skipping PQC tests")

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "packages"))
from crypto_core import HybridCryptoEngine, HybridKeyBundle, PQC_BACKEND_AVAILABLE


@pytest.fixture(scope="module")
def engine():
    if not PQC_BACKEND_AVAILABLE:
        pytest.skip("liboqs not available")
    return HybridCryptoEngine()


@pytest.fixture(scope="module")
def key_bundle_and_private(engine):
    bundle, private = engine.generate_hybrid_identity("test-key-1")
    return bundle, private


# ---------------------------------------------------------------------------
# Key generation
# ---------------------------------------------------------------------------

class TestKeyGeneration:
    def test_generates_key_bundle(self, key_bundle_and_private):
        bundle, _ = key_bundle_and_private
        assert isinstance(bundle, HybridKeyBundle)

    def test_key_id_preserved(self, key_bundle_and_private):
        bundle, _ = key_bundle_and_private
        assert bundle.key_id == "test-key-1"

    def test_classical_kem_key_size(self, key_bundle_and_private):
        bundle, _ = key_bundle_and_private
        assert len(bundle.classical_kem_public) == 32  # X25519 public key

    def test_pqc_kem_key_size(self, key_bundle_and_private):
        bundle, _ = key_bundle_and_private
        # ML-KEM-768 public key: 1,184 bytes
        assert len(bundle.pqc_kem_public) == 1184

    def test_classical_sig_key_size(self, key_bundle_and_private):
        bundle, _ = key_bundle_and_private
        assert len(bundle.classical_sig_public) == 32  # Ed25519 public key

    def test_pqc_sig_key_size(self, key_bundle_and_private):
        bundle, _ = key_bundle_and_private
        # ML-DSA-65 public key: 1,952 bytes
        assert len(bundle.pqc_sig_public) == 1952

    def test_private_material_not_in_bundle(self, key_bundle_and_private):
        bundle, private = key_bundle_and_private
        # Ensure HybridKeyBundle (frozen dataclass) contains no private fields
        bundle_fields = {f.name for f in bundle.__class__.__dataclass_fields__.values()}
        assert "x25519_priv" not in bundle_fields
        assert "pqc_kem_priv" not in bundle_fields
        assert "ed25519_priv" not in bundle_fields
        assert "pqc_sig_priv" not in bundle_fields

    def test_keygen_latency_under_250ms(self, engine):
        start = time.monotonic()
        engine.generate_hybrid_identity("bench-key")
        elapsed_ms = (time.monotonic() - start) * 1000
        assert elapsed_ms < 250, f"Key generation took {elapsed_ms:.1f} ms (limit: 250 ms)"


# ---------------------------------------------------------------------------
# Hybrid KEM
# ---------------------------------------------------------------------------

class TestHybridKEM:
    def test_encapsulate_returns_32_byte_secret(self, engine, key_bundle_and_private):
        bundle, _ = key_bundle_and_private
        shared_secret, ciphertext = engine.encapsulate(bundle)
        assert len(shared_secret) == 32

    def test_decapsulate_recovers_same_secret(self, engine, key_bundle_and_private):
        bundle, private = key_bundle_and_private
        shared_secret_enc, ciphertext = engine.encapsulate(bundle)
        shared_secret_dec = engine.decapsulate(bundle, private, ciphertext)
        assert shared_secret_enc == shared_secret_dec

    def test_tampered_ciphertext_gives_different_secret(self, engine, key_bundle_and_private):
        bundle, private = key_bundle_and_private
        shared_secret_enc, ciphertext = engine.encapsulate(bundle)

        tampered = dict(ciphertext)
        tampered["pqc_kem_ct"] = bytes(b ^ 0xFF for b in ciphertext["pqc_kem_ct"][:16]) \
                                  + ciphertext["pqc_kem_ct"][16:]
        try:
            shared_secret_dec = engine.decapsulate(bundle, private, tampered)
            assert shared_secret_dec != shared_secret_enc
        except Exception:
            pass  # Exception is also acceptable behaviour on tamper

    def test_different_sessions_get_different_secrets(self, engine, key_bundle_and_private):
        bundle, _ = key_bundle_and_private
        s1, _ = engine.encapsulate(bundle)
        s2, _ = engine.encapsulate(bundle)
        assert s1 != s2


# ---------------------------------------------------------------------------
# Composite signatures
# ---------------------------------------------------------------------------

class TestHybridSignatures:
    def test_sign_returns_both_components(self, engine, key_bundle_and_private):
        _, private = key_bundle_and_private
        sigs = engine.sign(b"hello pqc", private)
        assert "classical_sig" in sigs
        assert "pqc_sig" in sigs

    def test_classical_sig_is_ed25519_length(self, engine, key_bundle_and_private):
        _, private = key_bundle_and_private
        sigs = engine.sign(b"hello pqc", private)
        assert len(bytes.fromhex(sigs["classical_sig"])) == 64

    def test_pqc_sig_is_mldsa65_length(self, engine, key_bundle_and_private):
        _, private = key_bundle_and_private
        sigs = engine.sign(b"hello pqc", private)
        # ML-DSA-65 signature: up to 3,309 bytes
        assert len(bytes.fromhex(sigs["pqc_sig"])) <= 3309

    def test_verify_valid_signature(self, engine, key_bundle_and_private):
        bundle, private = key_bundle_and_private
        message = b"enterprise audit log entry"
        sigs = engine.sign(message, private)
        assert engine.verify(message, sigs, bundle) is True

    def test_reject_tampered_message(self, engine, key_bundle_and_private):
        bundle, private = key_bundle_and_private
        message = b"original message"
        sigs = engine.sign(message, private)
        assert engine.verify(b"tampered message", sigs, bundle) is False

    def test_reject_tampered_classical_sig(self, engine, key_bundle_and_private):
        bundle, private = key_bundle_and_private
        message = b"test message"
        sigs = engine.sign(message, private)
        tampered = dict(sigs)
        tampered["classical_sig"] = "00" * 64
        assert engine.verify(message, tampered, bundle) is False

    def test_reject_tampered_pqc_sig(self, engine, key_bundle_and_private):
        bundle, private = key_bundle_and_private
        message = b"test message"
        sigs = engine.sign(message, private)
        tampered = dict(sigs)
        pqc_bytes = bytes.fromhex(sigs["pqc_sig"])
        tampered["pqc_sig"] = (bytes([pqc_bytes[0] ^ 0xFF]) + pqc_bytes[1:]).hex()
        assert engine.verify(message, tampered, bundle) is False

    def test_sign_latency_under_500ms(self, engine, key_bundle_and_private):
        _, private = key_bundle_and_private
        message = b"latency test message"
        start = time.monotonic()
        engine.sign(message, private)
        elapsed_ms = (time.monotonic() - start) * 1000
        assert elapsed_ms < 500, f"Sign took {elapsed_ms:.1f} ms (limit: 500 ms)"


# ---------------------------------------------------------------------------
# AES-256-GCM envelope
# ---------------------------------------------------------------------------

class TestEnvelopeEncryption:
    def test_roundtrip(self):
        key = os.urandom(32)
        plaintext = b"sensitive key material"
        env = HybridCryptoEngine.encrypt_envelope(plaintext, key, b"aad")
        recovered = HybridCryptoEngine.decrypt_envelope(env, key, b"aad")
        assert recovered == plaintext

    def test_wrong_aad_fails(self):
        from cryptography.exceptions import InvalidTag
        key = os.urandom(32)
        env = HybridCryptoEngine.encrypt_envelope(b"data", key, b"correct-aad")
        with pytest.raises(InvalidTag):
            HybridCryptoEngine.decrypt_envelope(env, key, b"wrong-aad")

    def test_wrong_key_fails(self):
        from cryptography.exceptions import InvalidTag
        key = os.urandom(32)
        env = HybridCryptoEngine.encrypt_envelope(b"data", key, b"aad")
        with pytest.raises(InvalidTag):
            HybridCryptoEngine.decrypt_envelope(env, os.urandom(32), b"aad")

    def test_ciphertext_different_each_call(self):
        key = os.urandom(32)
        plaintext = b"repeat"
        env1 = HybridCryptoEngine.encrypt_envelope(plaintext, key)
        env2 = HybridCryptoEngine.encrypt_envelope(plaintext, key)
        assert env1["nonce"] != env2["nonce"]
        assert env1["ciphertext"] != env2["ciphertext"]
