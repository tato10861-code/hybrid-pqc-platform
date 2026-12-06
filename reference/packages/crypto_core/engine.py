"""
Hybrid PQC Engine — NIST FIPS 203 / FIPS 204 compliant.

Security constraints enforced:
  - No cryptographic algorithm implemented from scratch; all primitives from audited libraries.
  - Encryption and authorization are strictly separate concerns.
  - PQC key/signature sizes explicitly documented in constants.

Key sizes (ML-KEM-768):
  Public key:   1,184 bytes
  Secret key:   2,400 bytes
  Ciphertext:   1,088 bytes
  Shared secret:   32 bytes

Key sizes (ML-DSA-65):
  Public key:  1,952 bytes
  Secret key:  4,032 bytes
  Signature:   3,309 bytes (max)
"""

import os
from dataclasses import dataclass
from typing import Tuple

from cryptography.hazmat.primitives.asymmetric.x25519 import (
    X25519PrivateKey,
    X25519PublicKey,
)
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

try:
    import oqs  # liboqs-python — open-quantum-safe/liboqs

    PQC_BACKEND_AVAILABLE = True
except ImportError:
    PQC_BACKEND_AVAILABLE = False


# ---------------------------------------------------------------------------
# Public constants
# ---------------------------------------------------------------------------
KEM_ALGORITHM = "ML-KEM-768"       # NIST FIPS 203, security level 3
SIG_ALGORITHM = "ML-DSA-65"        # NIST FIPS 204, security level 3
HYBRID_KEM_SUITE = f"X25519+{KEM_ALGORITHM}"
HYBRID_SIG_SUITE = f"Ed25519+{SIG_ALGORITHM}"
HYBRID_KEM_COMBINER_LABEL = b"hybrid-kem-v1"


def combine_hybrid_kem_shared_secrets(
    ss_x25519: bytes,
    ss_mlkem: bytes,
    ek_x25519: bytes,
    ek_mlkem: bytes,
) -> bytes:
    """Combine the two KEM secrets using the cross-language v1 contract.

    Contract: HKDF-SHA256 with IKM ``ss_x25519 || ss_mlkem`` and info
    ``ek_x25519 || ek_mlkem || b"hybrid-kem-v1"``. This mirrors the
    TypeScript implementation byte-for-byte and is intentionally independent
    of liboqs so the compatibility vector can run in every CI job.
    """
    expected_lengths = ((ss_x25519, 32, "X25519 shared secret"),
                        (ss_mlkem, 32, "ML-KEM shared secret"),
                        (ek_x25519, 32, "X25519 recipient public key"),
                        (ek_mlkem, 1184, "ML-KEM recipient public key"))
    for value, expected, name in expected_lengths:
        if len(value) != expected:
            raise ValueError(f"Malformed {name}: expected {expected} bytes, got {len(value)}")

    return HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=None,
        info=ek_x25519 + ek_mlkem + HYBRID_KEM_COMBINER_LABEL,
    ).derive(ss_x25519 + ss_mlkem)


@dataclass(frozen=True)
class HybridKeyBundle:
    """Immutable public-key bundle — never contains private material."""

    key_id: str
    kem_suite: str
    sig_suite: str
    classical_kem_public: bytes
    pqc_kem_public: bytes
    classical_sig_public: bytes
    pqc_sig_public: bytes


class HybridCryptoEngine:
    """
    Hybrid PQC engine combining classical and post-quantum algorithms.

    Both layers must succeed independently; a break of one layer does NOT
    break the combined security (defense-in-depth against HNDL attacks).
    """

    def __init__(
        self,
        kem_alg: str = KEM_ALGORITHM,
        sig_alg: str = SIG_ALGORITHM,
    ) -> None:
        if not PQC_BACKEND_AVAILABLE:
            raise RuntimeError(
                "liboqs-python is not installed. "
                "Run: pip install liboqs-python  (requires liboqs C library)."
            )
        self.kem_alg = kem_alg
        self.sig_alg = sig_alg

    # ------------------------------------------------------------------
    # Key generation
    # ------------------------------------------------------------------

    def generate_hybrid_identity(
        self, key_id: str
    ) -> Tuple[HybridKeyBundle, dict]:
        """
        Generate a hybrid key bundle for both KEM and signing.

        Returns:
            (public_bundle, private_material)
            private_material MUST be stored in an isolated KMS —
            never persisted to application databases.
        """
        # --- Hybrid KEM keys (X25519 + ML-KEM-768) ---
        x25519_priv = X25519PrivateKey.generate()
        x25519_pub = x25519_priv.public_key().public_bytes_raw()

        with oqs.KeyEncapsulation(self.kem_alg) as kem:
            pqc_kem_pub = kem.generate_keypair()
            pqc_kem_priv = kem.export_secret_key()

        # --- Hybrid Sig keys (Ed25519 + ML-DSA-65) ---
        ed25519_priv = Ed25519PrivateKey.generate()
        ed25519_pub = ed25519_priv.public_key().public_bytes_raw()

        with oqs.Signature(self.sig_alg) as signer:
            pqc_sig_pub = signer.generate_keypair()
            pqc_sig_priv = signer.export_secret_key()

        public_bundle = HybridKeyBundle(
            key_id=key_id,
            kem_suite=HYBRID_KEM_SUITE,
            sig_suite=HYBRID_SIG_SUITE,
            classical_kem_public=x25519_pub,
            pqc_kem_public=pqc_kem_pub,
            classical_sig_public=ed25519_pub,
            pqc_sig_public=pqc_sig_pub,
        )

        # Private material — caller is responsible for secure storage
        private_material = {
            "x25519_priv": x25519_priv.private_bytes_raw(),
            "pqc_kem_priv": pqc_kem_priv,
            "ed25519_priv": ed25519_priv.private_bytes_raw(),
            "pqc_sig_priv": pqc_sig_priv,
        }

        return public_bundle, private_material

    # ------------------------------------------------------------------
    # Hybrid KEM — Encapsulate / Decapsulate
    # ------------------------------------------------------------------

    def encapsulate(self, bundle: HybridKeyBundle) -> Tuple[bytes, dict]:
        """
        Encapsulate a shared secret for the recipient identified by bundle.

        Returns:
            (shared_secret_32_bytes, ciphertext_dict)
        """
        # X25519 ephemeral DH
        ephem_priv = X25519PrivateKey.generate()
        ephem_pub = ephem_priv.public_key().public_bytes_raw()
        recipient_x25519_pub = X25519PublicKey.from_public_bytes(
            bundle.classical_kem_public
        )
        ss_classical = ephem_priv.exchange(recipient_x25519_pub)

        # ML-KEM-768
        with oqs.KeyEncapsulation(self.kem_alg) as kem:
            pqc_ct, ss_pqc = kem.encap_secret(bundle.pqc_kem_public)

        # Combine via the cross-language HKDF-SHA256 contract.
        shared_secret = combine_hybrid_kem_shared_secrets(
            ss_classical,
            ss_pqc,
            bundle.classical_kem_public,
            bundle.pqc_kem_public,
        )

        ciphertext = {"x25519_ephemeral_pub": ephem_pub, "pqc_kem_ct": pqc_ct}
        return shared_secret, ciphertext

    def decapsulate(
        self, bundle: HybridKeyBundle, private_material: dict, ciphertext: dict
    ) -> bytes:
        """Recover the shared secret from a ciphertext using the private key."""
        ephem_pub = ciphertext["x25519_ephemeral_pub"]
        pqc_ct = ciphertext["pqc_kem_ct"]

        x25519_priv = X25519PrivateKey.from_private_bytes(private_material["x25519_priv"])
        ephem_pub_key = X25519PublicKey.from_public_bytes(ephem_pub)
        ss_classical = x25519_priv.exchange(ephem_pub_key)

        with oqs.KeyEncapsulation(self.kem_alg, secret_key=private_material["pqc_kem_priv"]) as kem:
            ss_pqc = kem.decap_secret(pqc_ct)

        return combine_hybrid_kem_shared_secrets(
            ss_classical,
            ss_pqc,
            bundle.classical_kem_public,
            bundle.pqc_kem_public,
        )

    # ------------------------------------------------------------------
    # Hybrid Signatures — Sign / Verify
    # ------------------------------------------------------------------

    def sign(self, message: bytes, private_material: dict) -> dict:
        """
        Produce a composite signature (Ed25519 + ML-DSA-65).
        Both components are required for verification.
        """
        ed_priv = Ed25519PrivateKey.from_private_bytes(private_material["ed25519_priv"])
        classical_sig = ed_priv.sign(message)

        with oqs.Signature(self.sig_alg, secret_key=private_material["pqc_sig_priv"]) as signer:
            pqc_sig = signer.sign(message)

        return {
            "classical_sig": classical_sig.hex(),
            "pqc_sig": pqc_sig.hex(),
        }

    def verify(
        self, message: bytes, signatures: dict, bundle: HybridKeyBundle
    ) -> bool:
        """
        Verify a composite signature. Both Ed25519 AND ML-DSA-65 must pass.
        Returns False (never raises) on any verification failure.
        """
        try:
            ed_pub = Ed25519PublicKey.from_public_bytes(bundle.classical_sig_public)
            ed_pub.verify(bytes.fromhex(signatures["classical_sig"]), message)

            with oqs.Signature(self.sig_alg) as verifier:
                ok = verifier.verify(
                    message,
                    bytes.fromhex(signatures["pqc_sig"]),
                    bundle.pqc_sig_public,
                )
            return bool(ok)
        except Exception:
            return False

    # ------------------------------------------------------------------
    # Envelope encryption helper (AES-256-GCM)
    # ------------------------------------------------------------------

    @staticmethod
    def encrypt_envelope(plaintext: bytes, key_32: bytes, aad: bytes = b"") -> dict:
        """Encrypt data under a 32-byte session key using AES-256-GCM."""
        nonce = os.urandom(12)
        ct = AESGCM(key_32).encrypt(nonce, plaintext, aad)
        return {"nonce": nonce.hex(), "ciphertext": ct.hex()}

    @staticmethod
    def decrypt_envelope(envelope: dict, key_32: bytes, aad: bytes = b"") -> bytes:
        """Decrypt AES-256-GCM envelope."""
        return AESGCM(key_32).decrypt(
            bytes.fromhex(envelope["nonce"]),
            bytes.fromhex(envelope["ciphertext"]),
            aad,
        )
