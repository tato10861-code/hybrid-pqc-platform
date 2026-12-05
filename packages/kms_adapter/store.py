"""
Envelope KMS Adapter

Separates private key material from the application database using envelope
encryption: private keys are stored encrypted under a master key-encryption key
(KEK) and never appear in application logs or SQL queries.

Production swap: replace the AESGCM call with:
  - AWS KMS:          boto3.client("kms").encrypt(KeyId=CMK_ARN, Plaintext=...)
  - HashiCorp Vault:  client.secrets.transit.encrypt_data(key_name, plaintext_b64)
  - HSM via PKCS#11:  pkcs11.Mechanism(CKM_AES_GCM).encrypt(session_key, plaintext)

The interface (wrap / unwrap) remains identical regardless of the backend.
"""

import base64
import json
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


class EnvelopeKmsAdapter:
    """
    Wraps and unwraps private key material using AES-256-GCM envelope encryption.

    The tenant_id:key_id pair is used as Additional Authenticated Data (AAD),
    binding each wrapped blob to its owner — a blob stolen from one key cannot
    be replayed under another key's slot.
    """

    def __init__(self, master_kek_b64: str | None = None) -> None:
        raw_key = None

        if master_kek_b64:
            raw_key = base64.b64decode(master_kek_b64)
        else:
            hex_val = os.environ.get("PQC_MASTER_KEK_HEX")
            if hex_val:
                raw_key = bytes.fromhex(hex_val)

        if not raw_key or len(raw_key) != 32:
            raise ValueError(
                "A 32-byte master KEK is required. "
                "Set PQC_MASTER_KEK_HEX (hex) or pass master_kek_b64 (base64)."
            )

        self._kek = AESGCM(raw_key)

    def wrap_private_material(
        self,
        tenant_id: str,
        key_id: str,
        private_material: dict,
    ) -> str:
        """
        Serialize and encrypt private key material.

        Args:
            tenant_id: Tenant that owns the key (used as AAD).
            key_id:    Key version identifier (used as AAD).
            private_material: Dict of field_name → bytes.

        Returns:
            Base64-encoded wrapped blob (nonce ∥ ciphertext).
        """
        serialized = json.dumps(
            {k: base64.b64encode(v).decode("ascii") for k, v in private_material.items()}
        ).encode("utf-8")

        nonce = os.urandom(12)
        aad = f"{tenant_id}:{key_id}".encode("utf-8")
        ciphertext = self._kek.encrypt(nonce, serialized, aad)

        return base64.b64encode(nonce + ciphertext).decode("ascii")

    def unwrap_private_material(
        self,
        tenant_id: str,
        key_id: str,
        wrapped_blob_b64: str,
    ) -> dict:
        """
        Decrypt and deserialize private key material.

        Args:
            tenant_id:        Must match the tenant_id used during wrapping.
            key_id:           Must match the key_id used during wrapping.
            wrapped_blob_b64: Base64-encoded wrapped blob.

        Returns:
            Dict of field_name → bytes.

        Raises:
            cryptography.exceptions.InvalidTag: On tamper or wrong tenant/key_id.
        """
        raw = base64.b64decode(wrapped_blob_b64)
        nonce, ciphertext = raw[:12], raw[12:]
        aad = f"{tenant_id}:{key_id}".encode("utf-8")

        plaintext = self._kek.decrypt(nonce, ciphertext, aad)
        decoded = json.loads(plaintext.decode("utf-8"))

        return {k: base64.b64decode(v) for k, v in decoded.items()}
