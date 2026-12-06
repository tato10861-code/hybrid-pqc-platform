import Link from "next/link";

const features = [
  {
    icon: "🔐",
    title: "ML-KEM-768 Key Exchange",
    desc: "NIST FIPS 203 — Hybrid X25519 + ML-KEM for quantum-safe key encapsulation. HKDF-SHA256 combiner per IETF draft.",
    badge: "FIPS 203",
  },
  {
    icon: "✍️",
    title: "ML-DSA-65 Signatures",
    desc: "NIST FIPS 204 — Composite Ed25519 + ML-DSA-65 signatures. Both must verify for composite verification.",
    badge: "FIPS 204",
  },
  {
    icon: "🔑",
    title: "Key Lifecycle KMS",
    desc: "Full key state machine: active → verify_only → revoked. Zero-downtime rotation with dual-read window.",
    badge: "Enterprise",
  },
  {
    icon: "🏢",
    title: "Multi-Tenant Isolation",
    desc: "Complete data and key isolation per tenant. API key authentication with per-tenant rate limiting.",
    badge: "SaaS",
  },
  {
    icon: "📋",
    title: "Immutable Audit Log",
    desc: "Security audit trail covering key lifecycle and authentication events, for review and compliance reporting.",
    badge: "Audit trail",
  },
  {
    icon: "🛡️",
    title: "Harvest-Now-Decrypt-Later",
    desc: "Protect long-lived sensitive data today against future quantum adversaries storing encrypted traffic.",
    badge: "Future-proof",
  },
];

const stats = [
  { label: "NIST Security Level", value: "3", unit: "(192-bit)" },
  { label: "KEM Public Key Size", value: "1216", unit: "bytes" },
  { label: "Sig Public Key Size", value: "1984", unit: "bytes" },
  { label: "Hybrid Shared Secret", value: "256", unit: "bits" },
];

export default function LandingPage() {
  return (
    <div style={{ background: "#060b18", color: "#e2e8f0", minHeight: "100vh" }}>
      {/* Nav */}
      <nav style={{ borderBottom: "1px solid #1a2d4a", padding: "0 2rem" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 36, height: 36, background: "linear-gradient(135deg, #3b82f6, #0ea5e9)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>🔐</div>
            <span style={{ fontWeight: 700, fontSize: 18, letterSpacing: "-0.02em" }}>PQC Forge</span>
            <span style={{ background: "#1a2d4a", color: "#0ea5e9", fontSize: 11, padding: "2px 8px", borderRadius: 4, fontWeight: 600 }}>v1.0</span>
          </div>
          <div style={{ display: "flex", gap: 24, alignItems: "center" }}>
            <Link href="/overview" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 14 }}>Overview</Link>
            <Link href="/docs" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 14 }}>Docs</Link>
            <Link href="/keys" style={{ background: "#3b82f6", color: "white", padding: "8px 20px", borderRadius: 8, textDecoration: "none", fontSize: 14, fontWeight: 600 }}>Dashboard →</Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section style={{ padding: "100px 2rem 80px", textAlign: "center", maxWidth: 1200, margin: "0 auto" }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 100, padding: "6px 16px", marginBottom: 32, fontSize: 13, color: "#0ea5e9" }}>
          <span style={{ width: 8, height: 8, background: "#22c55e", borderRadius: "50%", display: "inline-block" }}></span>
          NIST FIPS 203 · FIPS 204 · Hybrid by design
        </div>
        <h1 style={{ fontSize: "clamp(2.5rem, 6vw, 4.5rem)", fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.03em", marginBottom: 24 }}>
          Protect Your Data Against<br />
          <span style={{ background: "linear-gradient(135deg, #3b82f6, #0ea5e9)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
            Quantum Adversaries — Today
          </span>
        </h1>
        <p style={{ fontSize: 20, color: "#94a3b8", maxWidth: 640, margin: "0 auto 48px", lineHeight: 1.7 }}>
          Enterprise hybrid post-quantum platform built on ML-KEM-768 (FIPS 203) and ML-DSA-65 (FIPS 204), the new NIST standards. Every key exchange and signature is layered over X25519 and Ed25519, so security holds as long as either component is unbroken.
        </p>
        <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
          <Link href="/keys" style={{ background: "#3b82f6", color: "white", padding: "14px 32px", borderRadius: 10, textDecoration: "none", fontWeight: 700, fontSize: 16 }}>
            Open Dashboard →
          </Link>
          <Link href="/api/health" style={{ background: "#0c1526", color: "#e2e8f0", padding: "14px 32px", borderRadius: 10, textDecoration: "none", fontWeight: 600, fontSize: 16, border: "1px solid #1a2d4a" }}>
            API Health Check
          </Link>
        </div>
      </section>

      {/* Stats */}
      <section style={{ padding: "0 2rem 80px", maxWidth: 1200, margin: "0 auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
          {stats.map((s) => (
            <div key={s.label} style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 12, padding: "24px", textAlign: "center" }}>
              <div style={{ fontSize: 36, fontWeight: 800, color: "#3b82f6", letterSpacing: "-0.03em" }}>{s.value}</div>
              <div style={{ fontSize: 12, color: "#0ea5e9", fontWeight: 600, marginBottom: 4 }}>{s.unit}</div>
              <div style={{ fontSize: 13, color: "#64748b" }}>{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section style={{ padding: "0 2rem 80px", maxWidth: 1200, margin: "0 auto" }}>
        <h2 style={{ textAlign: "center", fontSize: 32, fontWeight: 700, marginBottom: 48, letterSpacing: "-0.02em" }}>
          Enterprise Security Stack
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20 }}>
          {features.map((f) => (
            <div key={f.title} style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "28px", transition: "border-color 0.2s" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                <span style={{ fontSize: 28 }}>{f.icon}</span>
                <span style={{ background: "#0a1628", border: "1px solid #1a2d4a", color: "#0ea5e9", fontSize: 11, padding: "3px 10px", borderRadius: 6, fontWeight: 600 }}>{f.badge}</span>
              </div>
              <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 8, letterSpacing: "-0.01em" }}>{f.title}</h3>
              <p style={{ fontSize: 14, color: "#64748b", lineHeight: 1.7 }}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* API Quick Start */}
      <section style={{ padding: "0 2rem 100px", maxWidth: 900, margin: "0 auto" }}>
        <h2 style={{ textAlign: "center", fontSize: 28, fontWeight: 700, marginBottom: 32 }}>Quick Start</h2>
        <div style={{ background: "#0a1020", border: "1px solid #1a2d4a", borderRadius: 16, padding: "32px", fontFamily: "monospace", fontSize: 13, lineHeight: 2 }}>
          <div style={{ color: "#64748b" }}># 1. Create a tenant</div>
          <div><span style={{ color: "#0ea5e9" }}>POST</span> <span style={{ color: "#22c55e" }}>/api/v1/tenants</span> <span style={{ color: "#94a3b8" }}>{`{"name": "My Org"}`}</span></div>
          <br />
          <div style={{ color: "#64748b" }}># 2. Generate a hybrid KEM key pair</div>
          <div><span style={{ color: "#0ea5e9" }}>POST</span> <span style={{ color: "#22c55e" }}>/api/v1/keys</span> <span style={{ color: "#94a3b8" }}>X-API-Key: pqc_live_...</span></div>
          <div style={{ paddingLeft: 20, color: "#94a3b8" }}>{`{"key_type":"kem","algo_suite":"hybrid-kem-x25519-mlkem768"}`}</div>
          <br />
          <div style={{ color: "#64748b" }}># 3. Encapsulate a shared secret</div>
          <div><span style={{ color: "#0ea5e9" }}>POST</span> <span style={{ color: "#22c55e" }}>/api/v1/crypto/encapsulate</span></div>
          <div style={{ paddingLeft: 20, color: "#94a3b8" }}>{`{"key_id": "key_..."}`}</div>
          <br />
          <div style={{ color: "#64748b" }}># Response includes quantum-safe shared_secret + ciphertext</div>
        </div>
      </section>

      {/* Footer */}
      <footer style={{ borderTop: "1px solid #1a2d4a", padding: "32px 2rem", textAlign: "center", color: "#64748b", fontSize: 13 }}>
        <div>Built on <strong style={{ color: "#3b82f6" }}>@noble/post-quantum</strong> · NIST FIPS 203/204 · Vercel Edge</div>
        <div style={{ marginTop: 8 }}>Hybrid KEM: X25519 + ML-KEM-768 · Hybrid Sig: Ed25519 + ML-DSA-65</div>
      </footer>
    </div>
  );
}
