"use client";

import { useState, useEffect } from "react";

import { API_KEY } from "@/lib/client-api";
import { useI18n } from "@/i18n/provider";

type AuditEntry = {
  event_id: string;
  action: string;
  resource_id: string | null;
  outcome: "success" | "failure";
  source_ip: string | null;
  timestamp: string;
  details: Record<string, string | number | boolean>;
};

const ACTION_ICONS: Record<string, string> = {
  "key.create": "🔑",
  "key.rotate": "↻",
  "key.revoke": "🚫",
  "key.read": "👁",
  "crypto.encapsulate": "🔐",
  "crypto.decapsulate": "🔓",
  "crypto.sign": "✍️",
  "crypto.verify": "✅",
  "tenant.create": "🏢",
  "auth.failure": "⚠️",
  "rate_limit.exceeded": "🚦",
};

export default function AuditPage() {
  const { locale, t } = useI18n();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    const params = new URLSearchParams({ limit: "50" });
    if (actionFilter) params.set("action", actionFilter);
    fetch(`/api/v1/audit-log?${params}`, { headers: { "x-api-key": API_KEY } })
      .then((r) => r.json())
      .then((d) => { setEntries(d.items ?? []); setTotal(d.total ?? 0); })
      .finally(() => setLoading(false));
  }, [actionFilter]);

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 8px" }}>{t.audit.title}</h1>
        <p style={{ color: "#64748b", margin: 0, fontSize: 14 }}>
          {t.audit.subtitle(total)}
        </p>
      </div>

      <div style={{ display: "flex", gap: 12, marginBottom: 24, flexWrap: "wrap", alignItems: "center" }}>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          style={{ background: "#0c1526", border: "1px solid #1a2d4a", color: "#e2e8f0", padding: "8px 14px", borderRadius: 8, fontSize: 13 }}
        >
          <option value="">{t.audit.allActions}</option>
          <option value="key.create">key.create</option>
          <option value="key.rotate">key.rotate</option>
          <option value="key.revoke">key.revoke</option>
          <option value="crypto.encapsulate">crypto.encapsulate</option>
          <option value="crypto.decapsulate">crypto.decapsulate</option>
          <option value="crypto.sign">crypto.sign</option>
          <option value="crypto.verify">crypto.verify</option>
          <option value="auth.failure">auth.failure</option>
        </select>
        <div style={{ fontSize: 13, color: "#64748b" }}>
          {t.audit.showing(entries.length, total)}
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", color: "#64748b", padding: "48px 0" }}>{t.audit.loading}</div>
      ) : entries.length === 0 ? (
        <div style={{ textAlign: "center", padding: "64px 0", background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔍</div>
          <div style={{ color: "#94a3b8", fontSize: 16 }}>{t.audit.empty}</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {entries.map((e) => (
            <div key={e.event_id} style={{
              background: "#0c1526",
              border: `1px solid ${e.outcome === "failure" ? "#ef444430" : "#1a2d4a"}`,
              borderRadius: 12,
              padding: "14px 20px",
              display: "flex",
              alignItems: "center",
              gap: 16,
              flexWrap: "wrap",
            }}>
              <span style={{ fontSize: 20, flexShrink: 0 }}>{ACTION_ICONS[e.action] ?? "📋"}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ fontFamily: "monospace", fontSize: 13, color: "#0ea5e9", fontWeight: 600 }}>{e.action}</span>
                  <span style={{ background: e.outcome === "success" ? "#22c55e18" : "#ef444418", color: e.outcome === "success" ? "#22c55e" : "#ef4444", border: `1px solid ${e.outcome === "success" ? "#22c55e40" : "#ef444440"}`, fontSize: 11, padding: "2px 8px", borderRadius: 4, fontWeight: 600 }}>
                    {t.audit.outcomes[e.outcome]}
                  </span>
                </div>
                {e.resource_id && (
                  <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace", marginTop: 4 }}>{e.resource_id}</div>
                )}
                {Object.keys(e.details).length > 0 && (
                  <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                    {Object.entries(e.details).map(([k, v]) => `${k}: ${v}`).join(" · ")}
                  </div>
                )}
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 12, color: "#94a3b8" }}>{new Date(e.timestamp).toLocaleTimeString(locale)}</div>
                <div style={{ fontSize: 11, color: "#64748b" }}>{new Date(e.timestamp).toLocaleDateString(locale)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
