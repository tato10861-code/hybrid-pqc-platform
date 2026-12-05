"use client";

import { useState, useEffect } from "react";

const API_KEY = "pqc_live_demo_key_readonly_1234";

type Telemetry = {
  keys: { total: number; by_state: Record<string, number> };
  audit: { total_events: number; failures_24h: number; by_action: Record<string, number> };
  recent_operations: Array<{
    event_id: string;
    action: string;
    resource_id: string | null;
    outcome: string;
    timestamp: string;
    details: Record<string, string | number | boolean>;
  }>;
  supported_suites: Array<{ id: string; label: string; type: string; nist_level: number; public_key_bytes: number }>;
  platform: { version: string; standards: string[]; hybrid_mode: string };
};

function StatCard({ label, value, sub, color = "#3b82f6" }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 12, padding: "24px" }}>
      <div style={{ fontSize: 13, color: "#64748b", marginBottom: 8 }}>{label}</div>
      <div style={{ fontSize: 32, fontWeight: 700, color, letterSpacing: "-0.02em" }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <span style={{ background: `${color}18`, color, border: `1px solid ${color}40`, fontSize: 11, padding: "2px 8px", borderRadius: 4, fontWeight: 600, whiteSpace: "nowrap" }}>
      {label}
    </span>
  );
}

export default function DashboardPage() {
  const [tel, setTel] = useState<Telemetry | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/v1/telemetry", { headers: { "x-api-key": API_KEY } })
      .then((r) => r.json())
      .then(setTel)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "50vh", color: "#64748b", fontSize: 16 }}>
      Loading telemetry…
    </div>
  );

  const keyStates = tel?.keys.by_state ?? {};

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 }}>Security Overview</h1>
          <div style={{ background: "#0c1a30", border: "1px solid #22c55e40", color: "#22c55e", fontSize: 12, padding: "4px 12px", borderRadius: 100, display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
            <span style={{ width: 6, height: 6, background: "#22c55e", borderRadius: "50%", display: "inline-block" }}></span>
            All Systems Operational
          </div>
        </div>
        <p style={{ color: "#64748b", margin: 0, fontSize: 14 }}>
          Hybrid PQC Platform · {tel?.platform.hybrid_mode} · v{tel?.platform.version}
        </p>
      </div>

      {/* Standards badges */}
      <div style={{ display: "flex", gap: 8, marginBottom: 32, flexWrap: "wrap" }}>
        {tel?.platform.standards.map((s) => (
          <span key={s} style={{ background: "#0a1628", border: "1px solid #1a2d4a", color: "#0ea5e9", fontSize: 12, padding: "4px 12px", borderRadius: 6, fontWeight: 600 }}>{s}</span>
        ))}
      </div>

      {/* Stats grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 32 }}>
        <StatCard label="Total Keys" value={tel?.keys.total ?? 0} sub="All tenants" color="#3b82f6" />
        <StatCard label="Active Keys" value={keyStates["active"] ?? 0} sub="Ready for operations" color="#22c55e" />
        <StatCard label="Verify Only" value={keyStates["verify_only"] ?? 0} sub="Post-rotation" color="#f59e0b" />
        <StatCard label="Revoked" value={keyStates["revoked"] ?? 0} sub="Emergency / expired" color="#ef4444" />
        <StatCard label="Audit Events" value={tel?.audit.total_events ?? 0} sub="Total operations" color="#8b5cf6" />
        <StatCard label="Failures 24h" value={tel?.audit.failures_24h ?? 0} sub="Auth + crypto errors" color={tel?.audit.failures_24h ? "#ef4444" : "#22c55e"} />
      </div>

      {/* Supported suites */}
      <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px", marginBottom: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20, letterSpacing: "-0.01em" }}>Supported Algorithm Suites</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {tel?.supported_suites.map((s) => (
            <div key={s.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", background: "#080f20", borderRadius: 10, border: "1px solid #1a2d4a", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 20 }}>{s.type === "kem" ? "🔐" : "✍️"}</span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{s.label}</div>
                  <div style={{ fontSize: 12, color: "#64748b", fontFamily: "monospace" }}>{s.id}</div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Badge label={`NIST Level ${s.nist_level}`} color="#3b82f6" />
                <Badge label={`PK: ${s.public_key_bytes}B`} color="#8b5cf6" />
                <Badge label={s.type.toUpperCase()} color="#0ea5e9" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent operations */}
      <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20, letterSpacing: "-0.01em" }}>Recent Operations</h2>
        {(tel?.recent_operations.length ?? 0) === 0 ? (
          <div style={{ textAlign: "center", color: "#64748b", padding: "32px 0", fontSize: 14 }}>
            No operations yet. Try the Crypto Lab.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {tel?.recent_operations.slice(0, 8).map((op) => (
              <div key={op.event_id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", background: "#080f20", borderRadius: 10, border: "1px solid #1a2d4a", flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 8, height: 8, background: op.outcome === "success" ? "#22c55e" : "#ef4444", borderRadius: "50%", flexShrink: 0 }}></span>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, fontFamily: "monospace", color: "#0ea5e9" }}>{op.action}</div>
                    {op.resource_id && <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace" }}>{op.resource_id}</div>}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "#64748b" }}>{new Date(op.timestamp).toLocaleTimeString()}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
