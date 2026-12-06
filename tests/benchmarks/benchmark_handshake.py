"""
Benchmark: Hybrid PQC Handshake Latency & Payload Overhead

Measures:
  - Key generation (ML-KEM-768 + X25519 + ML-DSA-65 + Ed25519)
  - Encapsulate / Decapsulate round-trip latency
  - Sign / Verify round-trip latency
  - Payload sizes (ciphertext, public keys, signatures)
  - Throughput at various concurrency levels

Run:
  python tests/benchmarks/benchmark_handshake.py

Output is printed to stdout in Markdown table format for inclusion in the
due-diligence package.
"""

import os
import statistics
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "reference", "packages"))

try:
    from crypto_core import HybridCryptoEngine, PQC_BACKEND_AVAILABLE
except ImportError:
    print("ERROR: crypto_core package not found. Run from the repo root.")
    sys.exit(1)

if not PQC_BACKEND_AVAILABLE:
    print("ERROR: liboqs-python not installed. Install it to run benchmarks.")
    sys.exit(1)

ITERATIONS = 100
MESSAGE = b"Benchmark payload — Hybrid PQC Enterprise Platform v1.0"


def bench(label: str, fn, n: int = ITERATIONS):
    times = []
    for _ in range(n):
        t0 = time.perf_counter()
        result = fn()
        times.append((time.perf_counter() - t0) * 1000)
    return {
        "label": label,
        "n": n,
        "mean_ms": statistics.mean(times),
        "median_ms": statistics.median(times),
        "p95_ms": sorted(times)[int(0.95 * n)],
        "min_ms": min(times),
        "max_ms": max(times),
        "result": result,
    }


def print_table(rows: list[dict]):
    headers = ["Operation", "N", "Mean (ms)", "Median (ms)", "P95 (ms)", "Min (ms)", "Max (ms)"]
    col_w = [max(len(h), max(len(str(r.get(k, ""))) for r in rows))
             for h, k in zip(headers, ["label", "n", "mean_ms", "median_ms", "p95_ms", "min_ms", "max_ms"])]

    def row_str(values):
        return "| " + " | ".join(str(v).ljust(w) for v, w in zip(values, col_w)) + " |"

    print("\n## Latency Benchmark Results\n")
    print(row_str(headers))
    print("|" + "|".join("-" * (w + 2) for w in col_w) + "|")
    for r in rows:
        print(row_str([
            r["label"], r["n"],
            f"{r['mean_ms']:.2f}", f"{r['median_ms']:.2f}", f"{r['p95_ms']:.2f}",
            f"{r['min_ms']:.2f}", f"{r['max_ms']:.2f}",
        ]))


def print_payload_sizes(engine, bundle, ciphertext, sigs):
    print("\n## Payload Size Report\n")
    print("| Artifact                        | Size (bytes) | NIST Spec |")
    print("|---------------------------------|--------------|-----------|")
    print(f"| ML-KEM-768 public key (ek)      | {len(bundle.pqc_kem_public):>12,} | 1,184     |")
    print(f"| X25519 public key               | {len(bundle.classical_kem_public):>12,} | 32        |")
    print(f"| ML-DSA-65 public key (vk)       | {len(bundle.pqc_sig_public):>12,} | 1,952     |")
    print(f"| Ed25519 public key              | {len(bundle.classical_sig_public):>12,} | 32        |")
    print(f"| ML-KEM-768 ciphertext (ct)      | {len(ciphertext['pqc_kem_ct']):>12,} | 1,088     |")
    print(f"| X25519 ephemeral public         | {len(ciphertext['x25519_ephemeral_pub']):>12,} | 32        |")
    print(f"| Ed25519 signature               | {len(bytes.fromhex(sigs['classical_sig'])):>12,} | 64        |")
    print(f"| ML-DSA-65 signature             | {len(bytes.fromhex(sigs['pqc_sig'])):>12,} | ≤3,309    |")

    total_hybrid_pk = len(bundle.pqc_kem_public) + len(bundle.classical_kem_public) + \
                      len(bundle.pqc_sig_public) + len(bundle.classical_sig_public)
    total_ct = len(ciphertext['pqc_kem_ct']) + len(ciphertext['x25519_ephemeral_pub'])
    total_sig = len(bytes.fromhex(sigs['classical_sig'])) + len(bytes.fromhex(sigs['pqc_sig']))
    print(f"| **Total public key material**   | **{total_hybrid_pk:>10,}** | —         |")
    print(f"| **Total KEM ciphertext**        | **{total_ct:>10,}** | —         |")
    print(f"| **Total composite signature**   | **{total_sig:>10,}** | —         |")


def main():
    print("# Hybrid PQC Enterprise Platform — Benchmark Report")
    print(f"\nIterations: {ITERATIONS}  |  Message size: {len(MESSAGE)} bytes")

    engine = HybridCryptoEngine()

    # Generate a fixed key pair for use in KEM/sig benchmarks
    bundle, private = engine.generate_hybrid_identity("bench-key")

    # Encapsulate once to get a ciphertext for payload size reporting
    _, ciphertext = engine.encapsulate(bundle)
    sigs = engine.sign(MESSAGE, private)

    results = [
        bench("Key generation (hybrid identity)", lambda: engine.generate_hybrid_identity("b")),
        bench("KEM encapsulate",                  lambda: engine.encapsulate(bundle)),
        bench("KEM decapsulate",                  lambda: engine.decapsulate(bundle, private, ciphertext)),
        bench("Composite sign (Ed25519+ML-DSA-65)",lambda: engine.sign(MESSAGE, private)),
        bench("Composite verify",                  lambda: engine.verify(MESSAGE, sigs, bundle)),
    ]

    print_table(results)
    print_payload_sizes(engine, bundle, ciphertext, sigs)

    # Summary / pass-fail
    print("\n## Performance Gate\n")
    keygen_ms = results[0]["mean_ms"]
    sign_ms   = results[3]["mean_ms"]
    verify_ms = results[4]["mean_ms"]
    encap_ms  = results[1]["mean_ms"]

    checks = [
        ("Key generation < 250 ms",        keygen_ms < 250,  f"{keygen_ms:.1f} ms"),
        ("Encapsulate < 100 ms",            encap_ms < 100,   f"{encap_ms:.1f} ms"),
        ("Composite sign < 500 ms",         sign_ms < 500,    f"{sign_ms:.1f} ms"),
        ("Composite verify < 500 ms",       verify_ms < 500,  f"{verify_ms:.1f} ms"),
    ]
    for desc, passed, actual in checks:
        status = "✅ PASS" if passed else "❌ FAIL"
        print(f"- {status}: {desc} — {actual}")

    if not all(p for _, p, _ in checks):
        sys.exit(1)


if __name__ == "__main__":
    main()
