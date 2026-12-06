"use client";

import { useState, useEffect } from "react";

import { API_KEY } from "@/lib/client-api";
import { useI18n } from "@/i18n/provider";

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
  const { locale, t } = useI18n();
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
      {t.home.loading}
    </div>
  );

  const keyStates = tel?.keys?.by_state ?? {};

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 }}>{t.home.title}</h1>
          {(() => {
            const ok = (tel?.audit?.failures_24h ?? 0) === 0;
            const color = ok ? "#22c55e" : "#f59e0b";
            return (
              <div style={{ background: "#0c1a30", border: `1px solid ${color}40`, color, fontSize: 12, padding: "4px 12px", borderRadius: 100, display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                <span style={{ width: 6, height: 6, background: color, borderRadius: "50%", display: "inline-block" }}></span>
                {ok ? t.home.operational : t.home.attention}
              </div>
            );
          })()}
        </div>
        <p style={{ color: "#64748b", margin: 0, fontSize: 14 }}>
          {tel ? t.home.subtitle(tel.platform?.hybrid_mode, tel.platform?.version) : null}
        </p>
      </div>

      {/* Standards badges */}
      <div style={{ display: "flex", gap: 8, marginBottom: 32, flexWrap: "wrap" }}>
        {tel?.platform?.standards.map((s) => (
          <span key={s} style={{ background: "#0a1628", border: "1px solid #1a2d4a", color: "#0ea5e9", fontSize: 12, padding: "4px 12px", borderRadius: 6, fontWeight: 600 }}>{s}</span>
        ))}
      </div>

      {/* Stats grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 32 }}>
        <StatCard label={t.home.totalKeys} value={tel?.keys?.total ?? 0} sub={t.home.allTenants} color="#3b82f6" />
        <StatCard label={t.home.activeKeys} value={keyStates["active"] ?? 0} sub={t.home.readyForOps} color="#22c55e" />
        <StatCard label={t.home.verifyOnly} value={keyStates["verify_only"] ?? 0} sub={t.home.postRotation} color="#f59e0b" />
        <StatCard label={t.home.revoked} value={keyStates["revoked"] ?? 0} sub={t.home.revokedSub} color="#ef4444" />
        <StatCard label={t.home.auditEvents} value={tel?.audit?.total_events ?? 0} sub={t.home.totalOps} color="#8b5cf6" />
        <StatCard label={t.home.failures24h} value={tel?.audit?.failures_24h ?? 0} sub={t.home.failuresSub} color={tel?.audit?.failures_24h ? "#ef4444" : "#22c55e"} />
      </div>

      {/* Supported suites */}
      <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px", marginBottom: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20, letterSpacing: "-0.01em" }}>{t.home.suitesTitle}</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {tel?.supported_suites?.map((s) => (
            <div key={s.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", background: "#080f20", borderRadius: 10, border: "1px solid #1a2d4a", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 20 }}>{s.type === "kem" ? "🔐" : "✍️"}</span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{s.label}</div>
                  <div style={{ fontSize: 12, color: "#64748b", fontFamily: "monospace" }}>{s.id}</div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Badge label={t.home.nistLevel(s.nist_level)} color="#3b82f6" />
                <Badge label={t.home.publicKeyBytes(s.public_key_bytes)} color="#8b5cf6" />
                <Badge label={s.type.toUpperCase()} color="#0ea5e9" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent operations */}
      <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20, letterSpacing: "-0.01em" }}>{t.home.recentTitle}</h2>
        {(tel?.recent_operations?.length ?? 0) === 0 ? (
          <div style={{ textAlign: "center", color: "#64748b", padding: "32px 0", fontSize: 14 }}>
            {t.home.noOps}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {tel?.recent_operations?.slice(0, 8).map((op) => (
              <div key={op.event_id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", background: "#080f20", borderRadius: 10, border: "1px solid #1a2d4a", flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 8, height: 8, background: op.outcome === "success" ? "#22c55e" : "#ef4444", borderRadius: "50%", flexShrink: 0 }}></span>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, fontFamily: "monospace", color: "#0ea5e9" }}>{op.action}</div>
                    {op.resource_id && <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace" }}>{op.resource_id}</div>}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "#64748b" }}>{new Date(op.timestamp).toLocaleTimeString(locale)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
