"""
PQC Performance Benchmark — Hybrid PQC Enterprise Platform

Measures sign/verify latency and payload sizes for the hybrid crypto suite.
Outputs a JSON report saved to docs/BENCHMARKS.json and printed to stdout.

Run:
    python tests/benchmarks/benchmark_pqc.py
"""

import json
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "reference", "packages"))

try:
    from crypto_core import HybridCryptoEngine, PQC_BACKEND_AVAILABLE
except ImportError:
    print("ERROR: crypto_core package not found.")
    sys.exit(1)

ITERATIONS = 100
SAMPLE_PAYLOAD = b"enterprise-financial-record-payload-2026" * 8   # 320 bytes


def run_benchmark(iterations: int = ITERATIONS) -> dict:
    if not PQC_BACKEND_AVAILABLE:
        return {"error": "liboqs-python is not installed — cannot run benchmarks."}

    engine = HybridCryptoEngine(kem_alg="ML-KEM-768", sig_alg="ML-DSA-65")
    bundle, priv = engine.generate_hybrid_identity("bench_key_01")

    sign_times_ms: list[float] = []
    verify_times_ms: list[float] = []
    encap_times_ms: list[float] = []
    decap_times_ms: list[float] = []
    last_sig: dict = {}
    last_ss: bytes = b""
    last_ct: dict = {}

    for _ in range(iterations):
        t0 = time.perf_counter()
        last_sig = engine.sign(SAMPLE_PAYLOAD, priv)
        sign_times_ms.append((time.perf_counter() - t0) * 1000)

        t1 = time.perf_counter()
        valid = engine.verify(SAMPLE_PAYLOAD, last_sig, bundle)
        verify_times_ms.append((time.perf_counter() - t1) * 1000)
        assert valid is True, "verify() returned False on valid signature"

        t2 = time.perf_counter()
        last_ss, last_ct = engine.encapsulate(bundle)
        encap_times_ms.append((time.perf_counter() - t2) * 1000)

        t3 = time.perf_counter()
        engine.decapsulate(bundle, priv, last_ct)
        decap_times_ms.append((time.perf_counter() - t3) * 1000)

    def stats(times: list[float]) -> dict:
        s = sorted(times)
        n = len(s)
        return {
            "mean_ms":   round(sum(s) / n, 3),
            "median_ms": round(s[n // 2], 3),
            "p95_ms":    round(s[int(0.95 * n)], 3),
            "min_ms":    round(s[0], 3),
            "max_ms":    round(s[-1], 3),
        }

    report = {
        "suite": {
            "kem":  bundle.kem_suite,
            "sig":  bundle.sig_suite,
        },
        "iterations": iterations,
        "payload_bytes": len(SAMPLE_PAYLOAD),
        "latency": {
            "sign":    stats(sign_times_ms),
            "verify":  stats(verify_times_ms),
            "encap":   stats(encap_times_ms),
            "decap":   stats(decap_times_ms),
        },
        "sizes": {
            "public_kem_x25519_bytes":    len(bundle.classical_kem_public),
            "public_kem_mlkem768_bytes":  len(bundle.pqc_kem_public),
            "public_sig_ed25519_bytes":   len(bundle.classical_sig_public),
            "public_sig_mldsa65_bytes":   len(bundle.pqc_sig_public),
            "hybrid_public_key_bytes":    (
                len(bundle.classical_kem_public) + len(bundle.pqc_kem_public) +
                len(bundle.classical_sig_public) + len(bundle.pqc_sig_public)
            ),
            "kem_ciphertext_bytes":       len(last_ct["pqc_kem_ct"]) + len(last_ct["x25519_ephemeral_pub"]),
            "ed25519_sig_bytes":          len(bytes.fromhex(last_sig["classical_sig"])),
            "mldsa65_sig_bytes":          len(bytes.fromhex(last_sig["pqc_sig"])),
            "composite_signature_bytes":  (
                len(bytes.fromhex(last_sig["classical_sig"])) +
                len(bytes.fromhex(last_sig["pqc_sig"]))
            ),
        },
        "gates": {
            "sign_mean_lt_500ms":    stats(sign_times_ms)["mean_ms"] < 500,
            "verify_mean_lt_500ms":  stats(verify_times_ms)["mean_ms"] < 500,
            "encap_mean_lt_100ms":   stats(encap_times_ms)["mean_ms"] < 100,
            "decap_mean_lt_100ms":   stats(decap_times_ms)["mean_ms"] < 100,
        },
    }

    all_pass = all(report["gates"].values())
    report["overall"] = "PASS" if all_pass else "FAIL"
    return report


if __name__ == "__main__":
    report = run_benchmark()
    print(json.dumps(report, indent=2))

    # Save to docs/
    docs_path = os.path.join(
        os.path.dirname(__file__), "..", "..", "docs", "BENCHMARKS.json"
    )
    os.makedirs(os.path.dirname(docs_path), exist_ok=True)
    with open(docs_path, "w") as f:
        json.dump(report, f, indent=2)
    print(f"\nReport saved to {docs_path}")

    if report.get("overall") == "FAIL":
        sys.exit(1)
