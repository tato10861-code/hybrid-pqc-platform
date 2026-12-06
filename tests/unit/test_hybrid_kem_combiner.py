"""Cross-language compatibility tests for the hybrid KEM combiner."""

import json
import sys
from pathlib import Path

import pytest

pytest.importorskip("cryptography", reason="cryptography is required for combiner vectors")

sys.path.insert(0, str(Path(__file__).parents[2] / "reference" / "packages"))
from crypto_core import combine_hybrid_kem_shared_secrets  # noqa: E402


VECTOR_PATH = Path(__file__).parents[2] / "test-vectors" / "hybrid-kem-combiner-v1.json"


def load_vector() -> dict:
    return json.loads(VECTOR_PATH.read_text(encoding="utf-8"))


def test_hybrid_kem_combiner_matches_shared_vector() -> None:
    vector = load_vector()
    inputs = {name: bytes.fromhex(value) for name, value in vector["inputs"].items()}

    result = combine_hybrid_kem_shared_secrets(**inputs)

    assert result.hex() == vector["expected"]["expected_output"]


def test_hybrid_kem_combiner_rejects_malformed_lengths() -> None:
    vector = load_vector()
    inputs = {name: bytes.fromhex(value) for name, value in vector["inputs"].items()}
    inputs["ss_x25519"] = inputs["ss_x25519"][:-1]

    with pytest.raises(ValueError, match="Malformed X25519 shared secret"):
        combine_hybrid_kem_shared_secrets(**inputs)
