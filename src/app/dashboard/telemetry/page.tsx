"use client";

import { useState, useEffect } from "react";

const API_KEY = "pqc_live_demo_key_readonly_1234";

export default function TelemetryPage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = () => {
      fetch("/api/v1/telemetry", { headers: { "x-api-key": API_KEY } })
        .then((r) => r.json())
        .then(setData)
        .finally(() => setLoading(false));
    };
    load();
    const interval = setInterval(load, 10_000);
    return () => clearInterval(interval);
  }, []);

  if (loading) return <div style={{ color: "#64748b", padding: 48 }}>Loading telemetry…</div>;

  const keys = data?.keys as Record<string, unknown> ?? {};
  const audit = data?.audit as Record<string, unknown> ?? {};
  const byAction = audit.by_action as Record<string, number> ?? {};
  const platform = data?.platform as Record<string, unknown> ?? {};
  const suites = data?.supported_suites as Array<Record<string, unknown>> ?? [];

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 }}>Platform Telemetry</h1>
          <div style={{ fontSize: 12, color: "#64748b" }}>Auto-refresh every 10s</div>
        </div>
        <p style={{ color: "#64748b", marginTop: 8, fontSize: 14 }}>
          Real-time performance metrics and system health for your PQC deployment.
        </p>
      </div>

      {/* Platform info */}
      <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px", marginBottom: 24 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 16 }}>Platform Configuration</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
          <div>
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>VERSION</div>
            <div style={{ fontFamily: "monospace", color: "#3b82f6", fontWeight: 600 }}>v{platform.version as string}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>HYBRID MODE</div>
            <div style={{ fontFamily: "monospace", fontSize: 13, color: "#0ea5e9" }}>{platform.hybrid_mode as string}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>STANDARDS</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {((platform.standards as string[]) ?? []).map((s) => (
                <span key={s} style={{ background: "#3b82f618", color: "#3b82f6", border: "1px solid #3b82f640", fontSize: 11, padding: "2px 8px", borderRadius: 4, fontWeight: 600 }}>{s}</span>
              ))}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>IETF DRAFT</div>
            <div style={{ fontFamily: "monospace", fontSize: 12, color: "#94a3b8" }}>draft-ounsworth-cfrg-kem-combiners</div>
          </div>
        </div>
      </div>

      {/* Key metrics */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16, marginBottom: 24 }}>
        {[
          { label: "Total Keys", val: (keys.total as number) ?? 0, color: "#3b82f6" },
          { label: "Active", val: ((keys.by_state as Record<string, number>)?.active ?? 0), color: "#22c55e" },
          { label: "Verify Only", val: ((keys.by_state as Record<string, number>)?.verify_only ?? 0), color: "#f59e0b" },
          { label: "Revoked", val: ((keys.by_state as Record<string, number>)?.revoked ?? 0), color: "#ef4444" },
          { label: "Total Events", val: (audit.total_events as number) ?? 0, color: "#8b5cf6" },
          { label: "Failures 24h", val: (audit.failures_24h as number) ?? 0, color: "#ef4444" },
        ].map((m) => (
          <div key={m.label} style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 12, padding: "20px", textAlign: "center" }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: m.color, letterSpacing: "-0.02em" }}>{m.val}</div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>{m.label}</div>
          </div>
        ))}
      </div>

      {/* Operation breakdown */}
      {Object.keys(byAction).length > 0 && (
        <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px", marginBottom: 24 }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 16 }}>Operations Breakdown</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {Object.entries(byAction).sort(([, a], [, b]) => b - a).map(([action, count]) => {
              const max = Math.max(...Object.values(byAction));
              const pct = max > 0 ? (count / max) * 100 : 0;
              return (
                <div key={action}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontFamily: "monospace", fontSize: 13, color: "#0ea5e9" }}>{action}</span>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>{count}</span>
                  </div>
                  <div style={{ background: "#080f20", borderRadius: 4, height: 6 }}>
                    <div style={{ background: "#3b82f6", borderRadius: 4, height: 6, width: `${pct}%`, transition: "width 0.3s" }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Algorithm specs */}
      <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 16 }}>Algorithm Specifications</h2>
        <div style={{ overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #1a2d4a" }}>
                {["Suite ID", "Type", "NIST Level", "PK Bytes", "Classical", "PQC"].map((h) => (
                  <th key={h} style={{ padding: "8px 12px", textAlign: "left", color: "#64748b", fontWeight: 600, fontSize: 12, whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {suites.map((s) => (
                <tr key={s.id as string} style={{ borderBottom: "1px solid #1a2d4a10" }}>
                  <td style={{ padding: "12px", fontFamily: "monospace", color: "#0ea5e9", fontSize: 12 }}>{s.id as string}</td>
                  <td style={{ padding: "12px" }}>{(s.type as string).toUpperCase()}</td>
                  <td style={{ padding: "12px", textAlign: "center", color: "#3b82f6", fontWeight: 700 }}>{s.nist_level as number}</td>
                  <td style={{ padding: "12px", fontFamily: "monospace", color: "#94a3b8" }}>{s.public_key_bytes as number}</td>
                  <td style={{ padding: "12px", color: "#22c55e", fontSize: 12 }}>{(s.type as string) === "kem" ? "X25519" : "Ed25519"}</td>
                  <td style={{ padding: "12px", color: "#0ea5e9", fontSize: 12 }}>{(s.type as string) === "kem" ? "ML-KEM-768" : "ML-DSA-65"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
