"use client";

import { useEffect, useState } from "react";

const API_KEY = "pqc_live_demo_key_readonly_1234";

type Policy = {
  policy_id: string;
  tenant_id: string;
  kem_suite: string;
  sig_suite: string;
  allow_classical_fallback: boolean;
  rotation_interval_days: number;
  updated_at: string;
};

export default function PoliciesPage() {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [fallback, setFallback] = useState(false);
  const [rotationDays, setRotationDays] = useState(90);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadPolicy() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/policies", { headers: { "x-api-key": API_KEY } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to load policy");
      setPolicy(data);
      setFallback(data.allow_classical_fallback);
      setRotationDays(data.rotation_interval_days);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load policy");
    } finally {
      setLoading(false);
    }
  }

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadPolicy(); }, []);

  async function savePolicy() {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/v1/policies", {
        method: "POST",
        headers: { "x-api-key": API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ allow_classical_fallback: fallback, rotation_interval_days: rotationDays }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to save policy");
      setPolicy(data);
      setMessage("Policy saved and recorded in the audit log.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save policy");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 8px" }}>Crypto Policies</h1>
        <p style={{ color: "#64748b", margin: 0, fontSize: 14 }}>Configure and persist the authenticated tenant&apos;s algorithm policy.</p>
      </div>

      {loading ? <div style={{ color: "#64748b", padding: 48 }}>Loading policy…</div> : (
        <>
          {error && <div role="alert" style={{ background: "#3f1018", border: "1px solid #ef444460", color: "#fca5a5", padding: 14, borderRadius: 10, marginBottom: 20 }}>{error}</div>}
          {message && <div role="status" style={{ background: "#0b2a20", border: "1px solid #22c55e60", color: "#86efac", padding: 14, borderRadius: 10, marginBottom: 20 }}>{message}</div>}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20 }}>
            <section style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: 24 }}>
              <h2 style={{ fontSize: 16, margin: "0 0 20px" }}>Algorithm suites</h2>
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ background: "#080f20", border: "1px solid #1a2d4a", borderRadius: 10, padding: 14 }}>
                  <div style={{ color: "#64748b", fontSize: 11, fontWeight: 700, marginBottom: 6 }}>KEY ENCAPSULATION</div>
                  <code style={{ color: "#0ea5e9" }}>{policy?.kem_suite}</code>
                </div>
                <div style={{ background: "#080f20", border: "1px solid #1a2d4a", borderRadius: 10, padding: 14 }}>
                  <div style={{ color: "#64748b", fontSize: 11, fontWeight: 700, marginBottom: 6 }}>DIGITAL SIGNATURE</div>
                  <code style={{ color: "#0ea5e9" }}>{policy?.sig_suite}</code>
                </div>
              </div>
            </section>

            <section style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: 24 }}>
              <h2 style={{ fontSize: 16, margin: "0 0 20px" }}>Operational controls</h2>
              <label style={{ display: "flex", gap: 12, alignItems: "flex-start", color: "#cbd5e1", fontSize: 14, marginBottom: 20 }}>
                <input type="checkbox" checked={fallback} onChange={(e) => setFallback(e.target.checked)} style={{ marginTop: 3 }} />
                <span><strong>Allow classical fallback</strong><br /><small style={{ color: "#64748b" }}>Enable only for explicitly approved legacy clients.</small></span>
              </label>
              <label style={{ display: "block", color: "#cbd5e1", fontSize: 14 }}>
                <strong>Rotation interval (days)</strong>
                <input type="number" min={1} max={3650} value={rotationDays} onChange={(e) => setRotationDays(Number(e.target.value))} style={{ display: "block", marginTop: 8, width: "100%", background: "#080f20", border: "1px solid #1a2d4a", color: "#e2e8f0", padding: "10px 12px", borderRadius: 8 }} />
              </label>
              <button onClick={savePolicy} disabled={saving} style={{ marginTop: 20, width: "100%", background: "#3b82f6", color: "white", border: 0, padding: "11px 18px", borderRadius: 8, fontWeight: 700, cursor: saving ? "wait" : "pointer", opacity: saving ? 0.7 : 1 }}>
                {saving ? "Saving…" : "Save policy"}
              </button>
              {policy && <div style={{ color: "#64748b", fontSize: 11, marginTop: 12 }}>Last updated: {new Date(policy.updated_at).toLocaleString()}</div>}
            </section>
          </div>

          <div style={{ marginTop: 24, background: "#0a1628", border: "1px solid #3b82f640", borderRadius: 16, padding: 20, color: "#94a3b8", lineHeight: 1.7, fontSize: 13 }}>
            Classical fallback is disabled by default. The hybrid construction is an internal versioned design and is not presented as an IETF-compliant combiner or FIPS-validated module.
          </div>
        </>
      )}
    </div>
  );
}
