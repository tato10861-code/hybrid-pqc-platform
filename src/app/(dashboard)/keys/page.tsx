"use client";

import { useState, useEffect, useCallback } from "react";

import { API_KEY } from "@/lib/client-api";

type KeyVersion = {
  key_id: string;
  key_type: "kem" | "sig";
  algo_suite: string;
  state: "active" | "verify_only" | "revoked" | "retired";
  public_key: string;
  created_at: string;
  expires_at: string | null;
  rotated_at: string | null;
};

const STATE_COLORS: Record<string, string> = {
  active: "#22c55e",
  verify_only: "#f59e0b",
  revoked: "#ef4444",
  retired: "#64748b",
};

const SUITE_LABELS: Record<string, string> = {
  "hybrid-kem-x25519-mlkem768": "X25519 + ML-KEM-768",
  "hybrid-sig-ed25519-mldsa65": "Ed25519 + ML-DSA-65",
};

export default function KeysPage() {
  const [keys, setKeys] = useState<KeyVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [rotating, setRotating] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [dueCount, setDueCount] = useState<number | null>(null);
  const [form, setForm] = useState({ key_type: "kem", algo_suite: "hybrid-kem-x25519-mlkem768" });

  const fetchKeys = useCallback(() => {
    setLoading(true);
    fetch("/api/v1/keys", { headers: { "x-api-key": API_KEY } })
      .then((r) => r.json())
      .then((d) => setKeys(d.items ?? []))
      .finally(() => setLoading(false));
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { fetchKeys(); }, [fetchKeys]);

  useEffect(() => {
    fetch("/api/v1/tenants", { headers: { "x-api-key": API_KEY } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setReadOnly(Boolean(d?.read_only)))
      .catch(() => setReadOnly(false));
    fetch("/api/v1/keys/rotation-due", { headers: { "x-api-key": API_KEY } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setDueCount(typeof d?.total === "number" ? d.total : null))
      .catch(() => setDueCount(null));
  }, []);

  async function createKey() {
    setCreating(true);
    setActionError(null);
    const body = { key_type: form.key_type, algo_suite: form.algo_suite };
    const res = await fetch("/api/v1/keys", {
      method: "POST",
      headers: { "x-api-key": API_KEY, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) setActionError((await res.json().catch(() => null))?.error ?? "Key creation failed");
    fetchKeys();
    setCreating(false);
  }

  async function rotateKey(keyId: string) {
    setRotating(keyId);
    setActionError(null);
    const res = await fetch("/api/v1/keys/rotate", {
      method: "POST",
      headers: { "x-api-key": API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ key_id: keyId }),
    });
    if (!res.ok) setActionError((await res.json().catch(() => null))?.error ?? "Key rotation failed");
    fetchKeys();
    setRotating(null);
  }

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 8px" }}>Key Management</h1>
        <p style={{ color: "#64748b", margin: 0, fontSize: 14 }}>Generate, rotate, and revoke hybrid PQC key pairs. Keys never leave the KMS in plaintext.</p>
      </div>

      {dueCount !== null && dueCount > 0 && (
        <div role="status" style={{ background: "#1a1526", border: "1px solid #8b5cf650", color: "#c4b5fd", borderRadius: 10, padding: "12px 16px", marginBottom: 20, fontSize: 14 }}>
          <strong>{dueCount}</strong> key{dueCount === 1 ? "" : "s"} due for rotation (expired or beyond the rotation interval). Rotate manually below, or schedule <code style={{ fontFamily: "monospace" }}>POST /api/v1/keys/rotation-sweep</code> from your automation.
        </div>
      )}

      {readOnly && (
        <div role="status" style={{ background: "#2a1f0a", border: "1px solid #b45309", color: "#fcd34d", borderRadius: 10, padding: "12px 16px", marginBottom: 20, fontSize: 14 }}>
          This tenant is <strong>read-only</strong>: key generation, rotation, and revocation are disabled. Full tenants with write access are provisioned via <code style={{ fontFamily: "monospace" }}>POST /api/v1/tenants</code> using the <code style={{ fontFamily: "monospace" }}>x-provisioning-secret</code> header.
        </div>
      )}

      {actionError && (
        <div role="alert" style={{ background: "#2a1111", border: "1px solid #7f1d1d", color: "#fca5a5", borderRadius: 10, padding: "12px 16px", marginBottom: 20, fontSize: 14 }}>
          {actionError}
        </div>
      )}

      {/* Create key panel */}
      <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px", marginBottom: 28 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20 }}>Generate New Key Pair</h2>
        <div style={{ display: "flex", gap: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div>
            <label style={{ fontSize: 12, color: "#94a3b8", display: "block", marginBottom: 6, fontWeight: 600 }}>KEY TYPE</label>
            <select
              value={form.key_type}
              onChange={(e) => {
                const kt = e.target.value;
                setForm({ key_type: kt, algo_suite: kt === "kem" ? "hybrid-kem-x25519-mlkem768" : "hybrid-sig-ed25519-mldsa65" });
              }}
              style={{ background: "#080f20", border: "1px solid #1a2d4a", color: "#e2e8f0", padding: "10px 14px", borderRadius: 8, fontSize: 14, minWidth: 160 }}
            >
              <option value="kem">Key Encapsulation (KEM)</option>
              <option value="sig">Digital Signature (SIG)</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, color: "#94a3b8", display: "block", marginBottom: 6, fontWeight: 600 }}>ALGORITHM SUITE</label>
            <select
              value={form.algo_suite}
              onChange={(e) => setForm((f) => ({ ...f, algo_suite: e.target.value }))}
              style={{ background: "#080f20", border: "1px solid #1a2d4a", color: "#e2e8f0", padding: "10px 14px", borderRadius: 8, fontSize: 14, minWidth: 280 }}
            >
              {form.key_type === "kem" && <option value="hybrid-kem-x25519-mlkem768">X25519 + ML-KEM-768 (FIPS 203)</option>}
              {form.key_type === "sig" && <option value="hybrid-sig-ed25519-mldsa65">Ed25519 + ML-DSA-65 (FIPS 204)</option>}
            </select>
          </div>
          <button
            onClick={createKey}
            disabled={creating || readOnly}
            style={{ background: "#3b82f6", color: "white", border: "none", padding: "10px 24px", borderRadius: 8, fontWeight: 700, fontSize: 14, cursor: creating || readOnly ? "not-allowed" : "pointer", opacity: creating || readOnly ? 0.5 : 1 }}
          >
            {creating ? "Generating…" : "⚡ Generate Key Pair"}
          </button>
        </div>
        <div style={{ marginTop: 16, fontSize: 12, color: "#64748b" }}>
          {readOnly
            ? "Write operations are disabled for this read-only tenant."
            : "Keys are generated server-side. Private keys are envelope-encrypted and never exposed via API."}
        </div>
      </div>

      {/* Keys table */}
      {loading ? (
        <div style={{ textAlign: "center", color: "#64748b", padding: "48px 0" }}>Loading keys…</div>
      ) : keys.length === 0 ? (
        <div style={{ textAlign: "center", padding: "64px 0", background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔑</div>
          <div style={{ color: "#94a3b8", fontSize: 16, marginBottom: 8 }}>No keys yet</div>
          <div style={{ color: "#64748b", fontSize: 14 }}>Generate your first hybrid PQC key pair above</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {keys.map((kv) => (
            <div key={kv.key_id} style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 14, padding: "20px 24px" }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                    <span style={{ fontSize: 18 }}>{kv.key_type === "kem" ? "🔐" : "✍️"}</span>
                    <span style={{ fontFamily: "monospace", fontSize: 13, color: "#0ea5e9", fontWeight: 600 }}>{kv.key_id}</span>
                    <span style={{ background: `${STATE_COLORS[kv.state]}18`, color: STATE_COLORS[kv.state], border: `1px solid ${STATE_COLORS[kv.state]}40`, fontSize: 11, padding: "2px 10px", borderRadius: 100, fontWeight: 700 }}>
                      {kv.state.replace("_", " ").toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: "#94a3b8", marginBottom: 6 }}>
                    {SUITE_LABELS[kv.algo_suite] ?? kv.algo_suite}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b" }}>
                    Created: {new Date(kv.created_at).toLocaleString()}
                    {kv.expires_at && ` · Expires: ${new Date(kv.expires_at).toLocaleString()}`}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {kv.state === "active" && (
                    <button
                      onClick={() => rotateKey(kv.key_id)}
                      disabled={rotating === kv.key_id || readOnly}
                      style={{ background: "#0a1628", border: "1px solid #f59e0b40", color: "#f59e0b", padding: "8px 16px", borderRadius: 8, fontSize: 13, cursor: rotating === kv.key_id || readOnly ? "not-allowed" : "pointer", fontWeight: 600, opacity: readOnly ? 0.5 : 1 }}
                    >
                      {rotating === kv.key_id ? "Rotating…" : "↻ Rotate"}
                    </button>
                  )}
                </div>
              </div>
              {/* Public key preview */}
              <div style={{ marginTop: 14, padding: "10px 14px", background: "#080f20", borderRadius: 8, border: "1px solid #1a2d4a" }}>
                <div style={{ fontSize: 11, color: "#64748b", marginBottom: 4, fontWeight: 600 }}>PUBLIC KEY (base64url)</div>
                <div style={{ fontFamily: "monospace", fontSize: 11, color: "#94a3b8", wordBreak: "break-all", maxHeight: 40, overflow: "hidden" }}>
                  {kv.public_key.slice(0, 120)}…
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
