"""
KMS Adapter — Envelope Encryption key store.

Provides a production-ready interface for wrapping / unwrapping private key
material using AES-256-GCM envelope encryption.

In production, replace the in-process AESGCM implementation with a call to
AWS KMS, HashiCorp Vault Transit, or an HSM via PKCS#11, while keeping the
same wrap_private_material / unwrap_private_material interface.
"""

from .store import EnvelopeKmsAdapter

__all__ = ["EnvelopeKmsAdapter"]
__version__ = "1.0.0"
