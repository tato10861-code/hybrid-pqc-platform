"use client";

import { useState, useEffect, useCallback, useRef } from "react";

const REFRESH_INTERVAL = 30; // seconds
import { API_KEY } from "@/lib/client-api";
import { useI18n } from "@/i18n/provider";

type Deployment = {
  uid: string;
  name: string;
  url: string | null;
  state: string;
  target: string;
  created: number;
  ready: number | null;
  meta: {
    githubCommitSha: string | null;
    githubCommitMessage: string | null;
    githubCommitRef: string | null;
  };
};

type DeploymentData = {
  deployments: Deployment[];
  total: number;
  stats: { production: number; preview: number; ready: number; error: number };
  latest: Deployment | null;
  fetched_at: string;
  error?: string;
};

function stateColor(state: string) {
  switch (state) {
    case "READY": return "#22c55e";
    case "ERROR": return "#ef4444";
    case "BUILDING": return "#f59e0b";
    case "QUEUED": return "#0ea5e9";
    case "CANCELED": return "#64748b";
    default: return "#64748b";
  }
}

function targetColor(target: string) {
  return target === "production" ? "#f59e0b" : "#0ea5e9";
}

type AgoCopy = { s: (n: number) => string; m: (n: number) => string; h: (n: number) => string; d: (n: number) => string };

function relativeTime(ms: number, ago: AgoCopy) {
  const diff = Date.now() - ms;
  const s = Math.floor(diff / 1000);
  if (s < 60) return ago.s(s);
  const m = Math.floor(s / 60);
  if (m < 60) return ago.m(m);
  const h = Math.floor(m / 60);
  if (h < 24) return ago.h(h);
  return ago.d(Math.floor(h / 24));
}

function buildDuration(created: number, ready: number | null) {
  if (!ready) return null;
  const ms = ready - created;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

function StatCard({ label, value, color = "#3b82f6", sub }: { label: string; value: number; color?: string; sub?: string }) {
  return (
    <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 12, padding: "20px 24px" }}>
      <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 36, fontWeight: 700, color, letterSpacing: "-0.03em", lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: "#64748b", marginTop: 6 }}>{sub}</div>}
    </div>
  );
}

export default function DeploymentsPage() {
  const { locale, t } = useI18n();
  const [data, setData] = useState<DeploymentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [countdown, setCountdown] = useState(REFRESH_INTERVAL);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/deployments", { headers: { "x-api-key": API_KEY } });
      const json = await res.json();
      setData(json);
    } catch {
      setData({ deployments: [], total: 0, stats: { production: 0, preview: 0, ready: 0, error: 0 }, latest: null, fetched_at: new Date().toISOString(), error: t.deployments.networkError });
    } finally {
      setLoading(false);
      setCountdown(REFRESH_INTERVAL);
    }
  }, [t]);

  useEffect(() => {
    // Initial synchronization with the external deployment API.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchData();
  }, [fetchData]);

  // Countdown timer + auto-refresh
  useEffect(() => {
    countdownRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          fetchData();
          return REFRESH_INTERVAL;
        }
        return c - 1;
      });
    }, 1000);
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [fetchData]);

  const pct = ((REFRESH_INTERVAL - countdown) / REFRESH_INTERVAL) * 100;

  return (
    <div>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 32, flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: 0, marginBottom: 6 }}>{t.deployments.title}</h1>
          <p style={{ color: "#64748b", margin: 0, fontSize: 14 }}>
            {t.deployments.subtitle}
          </p>
        </div>

        {/* Refresh counter */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            onClick={fetchData}
            disabled={loading}
            style={{ background: "#0c1526", border: "1px solid #1a2d4a", color: "#94a3b8", fontSize: 13, padding: "8px 16px", borderRadius: 8, cursor: loading ? "not-allowed" : "pointer", fontWeight: 600, opacity: loading ? 0.5 : 1 }}
          >
            {loading ? t.deployments.refreshing : t.deployments.refresh}
          </button>

          <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 10, padding: "8px 14px", display: "flex", alignItems: "center", gap: 10, minWidth: 140 }}>
            {/* Circular progress */}
            <svg width="22" height="22" style={{ flexShrink: 0, transform: "rotate(-90deg)" }}>
              <circle cx="11" cy="11" r="9" fill="none" stroke="#1a2d4a" strokeWidth="2.5" />
              <circle
                cx="11" cy="11" r="9"
                fill="none"
                stroke="#3b82f6"
                strokeWidth="2.5"
                strokeDasharray={`${2 * Math.PI * 9}`}
                strokeDashoffset={`${2 * Math.PI * 9 * (1 - pct / 100)}`}
                strokeLinecap="round"
                style={{ transition: "stroke-dashoffset 0.9s linear" }}
              />
            </svg>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700, color: "#e2e8f0", letterSpacing: "-0.02em", lineHeight: 1 }}>{countdown}s</div>
              <div style={{ fontSize: 10, color: "#64748b", marginTop: 1 }}>{t.deployments.nextRefresh}</div>
            </div>
          </div>
        </div>
      </div>

      {data?.error && (
        <div style={{ background: "#1a0a0a", border: "1px solid #ef444440", borderRadius: 10, padding: "14px 18px", marginBottom: 24, color: "#ef4444", fontSize: 13 }}>
          ⚠ {data.error === "VERCEL_TOKEN or VERCEL_PROJECT_ID not configured"
            ? t.deployments.notConfigured
            : data.error}
        </div>
      )}

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16, marginBottom: 32 }}>
        <StatCard label={t.deployments.stats.total} value={data?.total ?? 0} color="#3b82f6" sub={t.deployments.stats.totalSub} />
        <StatCard label={t.deployments.stats.production} value={data?.stats?.production ?? 0} color="#f59e0b" sub={t.deployments.stats.productionSub} />
        <StatCard label={t.deployments.stats.preview} value={data?.stats?.preview ?? 0} color="#0ea5e9" sub={t.deployments.stats.previewSub} />
        <StatCard label={t.deployments.stats.ready} value={data?.stats?.ready ?? 0} color="#22c55e" sub={t.deployments.stats.readySub} />
        <StatCard label={t.deployments.stats.errors} value={data?.stats?.error ?? 0} color={data?.stats?.error ? "#ef4444" : "#22c55e"} sub={t.deployments.stats.errorsSub} />
      </div>

      {/* Latest deployment highlight */}
      {data?.latest && (
        <div style={{ background: "#0c1526", border: "1px solid #22c55e30", borderRadius: 16, padding: "20px 24px", marginBottom: 24 }}>
          <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>{t.deployments.latest}</div>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ background: `${stateColor(data.latest.state)}18`, color: stateColor(data.latest.state), border: `1px solid ${stateColor(data.latest.state)}40`, fontSize: 12, padding: "3px 10px", borderRadius: 6, fontWeight: 700 }}>
                  {data.latest.state}
                </span>
                <span style={{ background: `${targetColor(data.latest.target)}18`, color: targetColor(data.latest.target), border: `1px solid ${targetColor(data.latest.target)}40`, fontSize: 12, padding: "3px 10px", borderRadius: 6, fontWeight: 600 }}>
                  {data.latest.target.toUpperCase()}
                </span>
                {data.latest.meta.githubCommitRef && (
                  <span style={{ color: "#64748b", fontSize: 12, fontFamily: "monospace" }}>
                    {data.latest.meta.githubCommitRef}
                  </span>
                )}
              </div>
              {data.latest.meta.githubCommitMessage && (
                <div style={{ fontSize: 14, color: "#94a3b8", maxWidth: 500 }}>
                  {data.latest.meta.githubCommitMessage.split("\n")[0]}
                </div>
              )}
              {data.latest.meta.githubCommitSha && (
                <div style={{ fontSize: 12, color: "#475569", fontFamily: "monospace" }}>
                  {data.latest.meta.githubCommitSha}
                </div>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
              {data.latest.url && (
                <a href={data.latest.url} target="_blank" rel="noreferrer" style={{ color: "#3b82f6", fontSize: 13, textDecoration: "none", fontWeight: 600 }}>
                  {t.deployments.open}
                </a>
              )}
              <div style={{ fontSize: 12, color: "#64748b" }}>{relativeTime(data.latest.created, t.deployments.ago)}</div>
              {buildDuration(data.latest.created, data.latest.ready) && (
                <div style={{ fontSize: 12, color: "#64748b" }}>{t.deployments.builtIn(buildDuration(data.latest.created, data.latest.ready) ?? "")}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Deployment list */}
      <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, letterSpacing: "-0.01em" }}>{t.deployments.recent}</h2>
          {data?.fetched_at && (
            <div style={{ fontSize: 11, color: "#475569" }}>
              {t.deployments.updated(new Date(data.fetched_at).toLocaleTimeString(locale))}
            </div>
          )}
        </div>

        {loading && !data?.deployments?.length ? (
          <div style={{ textAlign: "center", color: "#64748b", padding: "32px 0", fontSize: 14 }}>{t.deployments.loading}</div>
        ) : !data?.deployments?.length ? (
          <div style={{ textAlign: "center", color: "#64748b", padding: "32px 0", fontSize: 14 }}>
            {data?.error ? t.deployments.couldNotLoad : t.deployments.none}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {data.deployments?.map((d) => (
              <div
                key={d.uid}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", background: "#080f20", borderRadius: 10, border: "1px solid #1a2d4a", flexWrap: "wrap", gap: 8 }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                  {/* State dot */}
                  <span style={{ width: 8, height: 8, background: stateColor(d.state), borderRadius: "50%", flexShrink: 0, boxShadow: d.state === "READY" ? `0 0 6px ${stateColor(d.state)}80` : undefined }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0", fontFamily: "monospace" }}>
                        {d.meta.githubCommitSha ?? d.uid.slice(0, 8)}
                      </span>
                      <span style={{ background: `${targetColor(d.target)}18`, color: targetColor(d.target), fontSize: 10, padding: "1px 7px", borderRadius: 4, fontWeight: 700, border: `1px solid ${targetColor(d.target)}40` }}>
                        {d.target}
                      </span>
                      <span style={{ background: `${stateColor(d.state)}18`, color: stateColor(d.state), fontSize: 10, padding: "1px 7px", borderRadius: 4, fontWeight: 700 }}>
                        {d.state}
                      </span>
                    </div>
                    {d.meta.githubCommitMessage && (
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 400 }}>
                        {d.meta.githubCommitMessage.split("\n")[0]}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
                  {buildDuration(d.created, d.ready) && (
                    <span style={{ fontSize: 11, color: "#475569" }}>{buildDuration(d.created, d.ready)}</span>
                  )}
                  <span style={{ fontSize: 12, color: "#64748b" }}>{relativeTime(d.created, t.deployments.ago)}</span>
                  {d.url && (
                    <a href={d.url} target="_blank" rel="noreferrer" style={{ color: "#3b82f6", fontSize: 12, textDecoration: "none", fontWeight: 600 }}>↗</a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
