"use client";

import { useState, useEffect, useCallback } from "react";

const REFRESH_INTERVAL = 30; // seconds
import { API_KEY } from "@/lib/client-api";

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

function relativeTime(ms: number) {
  const diff = Date.now() - ms;
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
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
  const [data, setData] = useState<DeploymentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  // Keep the countdown as derived state so the timer never performs a side effect
  // inside a state updater (which can be invoked more than once in Strict Mode).
  const remaining = tick % REFRESH_INTERVAL;
  const countdown = remaining === 0 ? REFRESH_INTERVAL : REFRESH_INTERVAL - remaining;
  const pct = ((REFRESH_INTERVAL - countdown) / REFRESH_INTERVAL) * 100;

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/deployments", { headers: { "x-api-key": API_KEY } });
      if (!res.ok) throw new Error(`Deployment API returned ${res.status}`);
      const json = (await res.json()) as DeploymentData;
      setData(json);
    } catch {
      setData({ deployments: [], total: 0, stats: { production: 0, preview: 0, ready: 0, error: 0 }, latest: null, fetched_at: new Date().toISOString(), error: "Network error" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial synchronization with the external deployment API.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (tick > 0 && tick % REFRESH_INTERVAL === 0) {
      void Promise.resolve().then(fetchData);
    }
  }, [tick, fetchData]);

  return (
    <div>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 32, flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: 0, marginBottom: 6 }}>Deployments</h1>
          <p style={{ color: "#64748b", margin: 0, fontSize: 14 }}>
            Live Vercel deployment status · hybrid-pqc-platform
          </p>
        </div>

        {/* Refresh counter */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            onClick={fetchData}
            disabled={loading}
            style={{ background: "#0c1526", border: "1px solid #1a2d4a", color: "#94a3b8", fontSize: 13, padding: "8px 16px", borderRadius: 8, cursor: loading ? "not-allowed" : "pointer", fontWeight: 600, opacity: loading ? 0.5 : 1 }}
          >
            {loading ? "Refreshing…" : "↻ Refresh"}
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
              <div style={{ fontSize: 10, color: "#64748b", marginTop: 1 }}>next refresh</div>
            </div>
          </div>
        </div>
      </div>

      {data?.error && (
        <div style={{ background: "#1a0a0a", border: "1px solid #ef444440", borderRadius: 10, padding: "14px 18px", marginBottom: 24, color: "#ef4444", fontSize: 13 }}>
          ⚠ {data.error === "VERCEL_TOKEN or VERCEL_PROJECT_ID not configured"
            ? "Vercel API not configured. Set VERCEL_TOKEN and VERCEL_PROJECT_ID environment variables to see live deployment data."
            : data.error}
        </div>
      )}

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16, marginBottom: 32 }}>
        <StatCard label="Total" value={data?.total ?? 0} color="#3b82f6" sub="All deployments" />
        <StatCard label="Production" value={data?.stats.production ?? 0} color="#f59e0b" sub="Live releases" />
        <StatCard label="Preview" value={data?.stats.preview ?? 0} color="#0ea5e9" sub="PR / branch" />
        <StatCard label="Ready" value={data?.stats.ready ?? 0} color="#22c55e" sub="Successful" />
        <StatCard label="Errors" value={data?.stats.error ?? 0} color={data?.stats.error ? "#ef4444" : "#22c55e"} sub="Failed builds" />
      </div>

      {/* Latest deployment highlight */}
      {data?.latest && (
        <div style={{ background: "#0c1526", border: "1px solid #22c55e30", borderRadius: 16, padding: "20px 24px", marginBottom: 24 }}>
          <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>Latest Deployment</div>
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
                  Open ↗
                </a>
              )}
              <div style={{ fontSize: 12, color: "#64748b" }}>{relativeTime(data.latest.created)}</div>
              {buildDuration(data.latest.created, data.latest.ready) && (
                <div style={{ fontSize: 12, color: "#64748b" }}>Built in {buildDuration(data.latest.created, data.latest.ready)}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Deployment list */}
      <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, letterSpacing: "-0.01em" }}>Recent Deployments</h2>
          {data?.fetched_at && (
            <div style={{ fontSize: 11, color: "#475569" }}>
              Updated {new Date(data.fetched_at).toLocaleTimeString()}
            </div>
          )}
        </div>

        {loading && !data?.deployments.length ? (
          <div style={{ textAlign: "center", color: "#64748b", padding: "32px 0", fontSize: 14 }}>Loading deployments…</div>
        ) : !data?.deployments.length ? (
          <div style={{ textAlign: "center", color: "#64748b", padding: "32px 0", fontSize: 14 }}>
            {data?.error ? "Could not load deployments." : "No deployments found."}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {data.deployments.map((d) => (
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
                  <span style={{ fontSize: 12, color: "#64748b" }}>{relativeTime(d.created)}</span>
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
