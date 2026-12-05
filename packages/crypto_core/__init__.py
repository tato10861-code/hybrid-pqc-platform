"""
Hybrid Post-Quantum Cryptography Core Engine
NIST FIPS 203 (ML-KEM-768) + FIPS 204 (ML-DSA-65) over classical X25519 / Ed25519.
"""
from .engine import HybridCryptoEngine, HybridKeyBundle, PQC_BACKEND_AVAILABLE

__all__ = ["HybridCryptoEngine", "HybridKeyBundle", "PQC_BACKEND_AVAILABLE"]
__version__ = "1.0.0"
