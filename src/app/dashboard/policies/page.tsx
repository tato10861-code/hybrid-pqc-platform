"use client";

export default function PoliciesPage() {
  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 8px" }}>Crypto Policies</h1>
        <p style={{ color: "#64748b", margin: 0, fontSize: 14 }}>Configure per-tenant algorithm policies, fallback behavior, and key rotation schedules.</p>
      </div>

      {/* Policy cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20 }}>
        {[
          {
            title: "Key Encapsulation Policy",
            icon: "🔐",
            primary: "hybrid-kem-x25519-mlkem768",
            fallback: "x25519 (classical fallback)",
            rotationDays: 90,
            status: "active",
            nistLevel: 3,
          },
          {
            title: "Digital Signature Policy",
            icon: "✍️",
            primary: "hybrid-sig-ed25519-mldsa65",
            fallback: "ed25519 (classical fallback)",
            rotationDays: 365,
            status: "active",
            nistLevel: 3,
          },
        ].map((p) => (
          <div key={p.title} style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 24 }}>{p.icon}</span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{p.title}</div>
                  <div style={{ fontSize: 12, color: "#64748b" }}>NIST Level {p.nistLevel}</div>
                </div>
              </div>
              <span style={{ background: "#22c55e18", color: "#22c55e", border: "1px solid #22c55e40", fontSize: 11, padding: "3px 10px", borderRadius: 100, fontWeight: 600 }}>
                {p.status.toUpperCase()}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ background: "#080f20", border: "1px solid #1a2d4a", borderRadius: 10, padding: "14px" }}>
                <div style={{ fontSize: 11, color: "#64748b", marginBottom: 6, fontWeight: 600 }}>PRIMARY SUITE</div>
                <div style={{ fontFamily: "monospace", fontSize: 13, color: "#3b82f6" }}>{p.primary}</div>
              </div>
              <div style={{ background: "#080f20", border: "1px solid #1a2d4a", borderRadius: 10, padding: "14px" }}>
                <div style={{ fontSize: 11, color: "#64748b", marginBottom: 6, fontWeight: 600 }}>CLASSICAL FALLBACK</div>
                <div style={{ fontFamily: "monospace", fontSize: 13, color: "#f59e0b" }}>{p.fallback}</div>
                <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>Only for legacy clients that don&apos;t support PQC extensions</div>
              </div>
              <div style={{ background: "#080f20", border: "1px solid #1a2d4a", borderRadius: 10, padding: "14px" }}>
                <div style={{ fontSize: 11, color: "#64748b", marginBottom: 6, fontWeight: 600 }}>AUTO-ROTATION</div>
                <div style={{ fontSize: 14, color: "#0ea5e9", fontWeight: 600 }}>Every {p.rotationDays} days</div>
                <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>Zero-downtime rotation with verify_only window</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Security advisory */}
      <div style={{ marginTop: 24, background: "#0a1628", border: "1px solid #3b82f640", borderRadius: 16, padding: "20px 24px" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span style={{ fontSize: 20, flexShrink: 0 }}>ℹ️</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14, color: "#3b82f6", marginBottom: 6 }}>Harvest-Now-Decrypt-Later Threat</div>
            <div style={{ fontSize: 13, color: "#94a3b8", lineHeight: 1.7 }}>
              Data classified as <strong>highly sensitive</strong> (long-lived secrets, PHI, financial records, signing keys) should be migrated to hybrid PQC encryption today.
              Adversaries may be storing encrypted traffic now, to decrypt it once a cryptographically-relevant quantum computer becomes available.
              The hybrid approach ensures safety even if one algorithm is broken in the future.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
