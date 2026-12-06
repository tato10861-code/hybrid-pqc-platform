import Link from "next/link";

export default function DocsPage() {
  return (
    <div style={{ background: "#060b18", color: "#e2e8f0", minHeight: "100vh", padding: "0 2rem" }}>
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "80px 0" }}>
        <Link href="/" style={{ color: "#64748b", textDecoration: "none", fontSize: 14, display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 48 }}>
          ← Back to Home
        </Link>

        <h1 style={{ fontSize: 36, fontWeight: 800, letterSpacing: "-0.03em", marginBottom: 12 }}>API Documentation</h1>
        <p style={{ color: "#94a3b8", fontSize: 18, marginBottom: 48 }}>
          Hybrid PQC Platform — NIST FIPS 203/204 Compliant REST API
        </p>

        {[
          {
            method: "POST", path: "/api/v1/tenants", auth: false,
            title: "Create Tenant",
            body: `{"name": "My Organization"}`,
            resp: `{"tenant_id": "tenant_...", "api_key": "pqc_live_...", "plan": "starter"}`,
          },
          {
            method: "POST", path: "/api/v1/keys", auth: true,
            title: "Generate Key Pair",
            body: `{"key_type": "kem", "algo_suite": "hybrid-kem-x25519-mlkem768"}`,
            resp: `{"key_id": "key_...", "state": "active", "public_key": "...", "algo_suite": "..."}`,
          },
          {
            method: "GET", path: "/api/v1/keys", auth: true,
            title: "List Keys",
            body: null,
            resp: `{"items": [...], "total": 5}`,
          },
          {
            method: "POST", path: "/api/v1/keys/rotate", auth: true,
            title: "Rotate Key (zero-downtime)",
            body: `{"key_id": "key_..."}`,
            resp: `{"old_key": {..., "state": "verify_only"}, "new_key": {..., "state": "active"}}`,
          },
          {
            method: "POST", path: "/api/v1/crypto/encapsulate", auth: true,
            title: "Encapsulate (ML-KEM-768 + X25519)",
            body: `{"key_id": "key_..."}`,
            resp: `{"shared_secret": "...", "ciphertext": {"x25519_ephemeral_pub": "...", "ml_kem_ct": "..."}, "latency_ms": 12}`,
          },
          {
            method: "POST", path: "/api/v1/crypto/decapsulate", auth: true,
            title: "Decapsulate",
            body: `{"key_id": "key_...", "ciphertext": {"x25519_ephemeral_pub": "...", "ml_kem_ct": "..."}}`,
            resp: `{"shared_secret": "...", "latency_ms": 8}`,
          },
          {
            method: "POST", path: "/api/v1/crypto/sign", auth: true,
            title: "Sign (ML-DSA-65 + Ed25519)",
            body: `{"key_id": "key_...", "message": "<base64url>"}`,
            resp: `{"signature": "<composite_base64url>", "latency_ms": 24}`,
          },
          {
            method: "POST", path: "/api/v1/crypto/verify", auth: true,
            title: "Verify Composite Signature",
            body: `{"key_id": "key_...", "message": "<base64url>", "signature": "<composite_base64url>"}`,
            resp: `{"valid": true, "key_state": "active", "latency_ms": 18}`,
          },
          {
            method: "GET", path: "/api/v1/telemetry", auth: true,
            title: "Platform Telemetry",
            body: null,
            resp: `{"keys": {...}, "audit": {...}, "supported_suites": [...]}`,
          },
        ].map((ep) => (
          <div key={ep.path} style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px", marginBottom: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
              <span style={{ background: ep.method === "POST" ? "#3b82f618" : "#22c55e18", color: ep.method === "POST" ? "#3b82f6" : "#22c55e", border: `1px solid ${ep.method === "POST" ? "#3b82f640" : "#22c55e40"}`, fontFamily: "monospace", fontWeight: 700, fontSize: 12, padding: "4px 10px", borderRadius: 6 }}>
                {ep.method}
              </span>
              <code style={{ color: "#0ea5e9", fontSize: 15, fontFamily: "monospace" }}>{ep.path}</code>
              {ep.auth && <span style={{ background: "#f59e0b18", color: "#f59e0b", border: "1px solid #f59e0b40", fontSize: 11, padding: "2px 8px", borderRadius: 4, fontWeight: 600 }}>Requires X-API-Key</span>}
            </div>
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 12 }}>{ep.title}</div>
            {ep.body && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6, fontWeight: 600 }}>REQUEST BODY</div>
                <code style={{ display: "block", background: "#080f20", border: "1px solid #1a2d4a", borderRadius: 8, padding: "12px 16px", fontSize: 13, color: "#94a3b8", fontFamily: "monospace" }}>
                  {ep.body}
                </code>
              </div>
            )}
            <div>
              <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6, fontWeight: 600 }}>RESPONSE</div>
              <code style={{ display: "block", background: "#080f20", border: "1px solid #22c55e30", borderRadius: 8, padding: "12px 16px", fontSize: 13, color: "#22c55e", fontFamily: "monospace" }}>
                {ep.resp}
              </code>
            </div>
          </div>
        ))}

        <div style={{ marginTop: 48, background: "#0a1628", border: "1px solid #3b82f640", borderRadius: 16, padding: "24px" }}>
          <div style={{ fontWeight: 700, fontSize: 15, color: "#3b82f6", marginBottom: 12 }}>Demo API Key</div>
          <code style={{ fontFamily: "monospace", color: "#0ea5e9", fontSize: 14 }}>
            {process.env.NEXT_PUBLIC_DEMO_API_KEY ? "Configured via NEXT_PUBLIC_DEMO_API_KEY" : "Not configured — set NEXT_PUBLIC_DEMO_API_KEY to enable the demo tenant"}
          </code>
          <div style={{ color: "#64748b", fontSize: 13, marginTop: 8 }}>Read-only access to demo tenant. Rate limited to 100 req/min.</div>
        </div>
      </div>
    </div>
  );
}
