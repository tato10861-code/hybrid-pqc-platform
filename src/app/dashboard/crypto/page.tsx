"use client";

import { useState, useEffect } from "react";

import { API_KEY } from "@/lib/client-api";

type KeyInfo = { key_id: string; key_type: string; state: string; algo_suite: string };

function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function readApiResponse(response: Response): Promise<Record<string, unknown>> {
  const data = await response.json().catch(() => ({ error: "Invalid API response" }));
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status})`);
  return data;
}

export default function CryptoLabPage() {
  const [keys, setKeys] = useState<KeyInfo[]>([]);
  const [tab, setTab] = useState<"kem" | "sign">("kem");
  const [readOnly, setReadOnly] = useState(false);

  // KEM state
  const [kemKey, setKemKey] = useState("");
  const [kemResult, setKemResult] = useState<Record<string, unknown> | null>(null);
  const [kemLoading, setKemLoading] = useState(false);
  const [decapResult, setDecapResult] = useState<Record<string, unknown> | null>(null);

  // Sign state
  const [sigKey, setSigKey] = useState("");
  const [message, setMessage] = useState("Hello, Quantum-Safe World!");
  const [sigResult, setSigResult] = useState<Record<string, unknown> | null>(null);
  const [sigLoading, setSigLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/v1/keys", { headers: { "x-api-key": API_KEY } })
      .then((r) => r.json())
      .then((d) => setKeys((d.items ?? []).filter((k: KeyInfo) => k.state === "active")));
    fetch("/api/v1/tenants", { headers: { "x-api-key": API_KEY } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setReadOnly(Boolean(d?.read_only)))
      .catch(() => setReadOnly(false));
  }, []);

  async function doEncapsulate() {
    setKemLoading(true);
    setKemResult(null);
    try {
      const r = await fetch("/api/v1/crypto/encapsulate", {
        method: "POST",
        headers: { "x-api-key": API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ key_id: kemKey }),
      });
      setKemResult(await readApiResponse(r));
    } catch (error) {
      setKemResult({ error: error instanceof Error ? error.message : "Encapsulation failed" });
    }
    setKemLoading(false);
  }

  async function doDecapsulate() {
    if (!kemResult) return;
    const ct = (kemResult as Record<string, unknown>).ciphertext as Record<string, string>;
    try {
      const r = await fetch("/api/v1/crypto/decapsulate", {
        method: "POST",
        headers: { "x-api-key": API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ key_id: kemKey, ciphertext: ct }),
      });
      setDecapResult(await readApiResponse(r));
    } catch (error) {
      setDecapResult({ error: error instanceof Error ? error.message : "Decapsulation failed" });
    }
  }

  async function doSign() {
    setSigLoading(true);
    setSigResult(null);
    setVerifyResult(null);
    const msgB64 = toBase64Url(message);
    try {
      const r = await fetch("/api/v1/crypto/sign", {
        method: "POST",
        headers: { "x-api-key": API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ key_id: sigKey, message: msgB64 }),
      });
      setSigResult(await readApiResponse(r));
    } catch (error) {
      setSigResult({ error: error instanceof Error ? error.message : "Signing failed" });
    }
    setSigLoading(false);
  }

  async function doVerify() {
    if (!sigResult) return;
    const msgB64 = toBase64Url(message);
    try {
      const r = await fetch("/api/v1/crypto/verify", {
        method: "POST",
        headers: { "x-api-key": API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ key_id: sigKey, message: msgB64, signature: (sigResult as Record<string, string>).signature }),
      });
      const data = await readApiResponse(r);
      setVerifyResult(data.valid === true);
    } catch {
      setVerifyResult(false);
    }
  }

  const kemKeys = keys.filter((k) => k.key_type === "kem");
  const sigKeys = keys.filter((k) => k.key_type === "sig");

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 8px" }}>Crypto Lab</h1>
        <p style={{ color: "#64748b", margin: 0, fontSize: 14 }}>
          Interactive hybrid PQC operations. Live demonstration of ML-KEM-768 encapsulation and ML-DSA-65 signing.
        </p>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 28, background: "#080f20", padding: 4, borderRadius: 10, border: "1px solid #1a2d4a", width: "fit-content" }}>
        {(["kem", "sign"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              padding: "8px 24px",
              borderRadius: 8,
              border: "none",
              cursor: "pointer",
              fontWeight: 700,
              fontSize: 14,
              background: tab === t ? "#1a2d4a" : "transparent",
              color: tab === t ? "#e2e8f0" : "#64748b",
              transition: "all 0.15s",
            }}
          >
            {t === "kem" ? "🔐 Key Exchange (KEM)" : "✍️ Signatures"}
          </button>
        ))}
      </div>

      {tab === "kem" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20 }}>Encapsulate</h2>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, color: "#94a3b8", display: "block", marginBottom: 6, fontWeight: 600 }}>SELECT KEM KEY</label>
              {kemKeys.length === 0 ? (
                <div style={{ color: "#fcd34d", fontSize: 13 }}>
                  {readOnly
                    ? "No active KEM keys. This tenant is read-only — key generation is disabled. Provision a full tenant via POST /api/v1/tenants (x-provisioning-secret header) to generate keys."
                    : "No active KEM keys — generate one in Key Management first."}
                </div>
              ) : (
                <select
                  value={kemKey}
                  onChange={(e) => setKemKey(e.target.value)}
                  style={{ background: "#080f20", border: "1px solid #1a2d4a", color: "#e2e8f0", padding: "10px 14px", borderRadius: 8, fontSize: 13, width: "100%", fontFamily: "monospace" }}
                >
                  <option value="">Select a key…</option>
                  {kemKeys.map((k) => <option key={k.key_id} value={k.key_id}>{k.key_id}</option>)}
                </select>
              )}
            </div>
            <button
              onClick={doEncapsulate}
              disabled={!kemKey || kemLoading}
              style={{ background: "#3b82f6", color: "white", border: "none", padding: "10px 24px", borderRadius: 8, fontWeight: 700, fontSize: 14, cursor: kemKey ? "pointer" : "not-allowed", opacity: kemKey ? 1 : 0.5, width: "100%" }}
            >
              {kemLoading ? "Encapsulating…" : "⚡ Encapsulate"}
            </button>

            {kemResult && (
              <div style={{ marginTop: 16, background: "#080f20", border: "1px solid #22c55e30", borderRadius: 10, padding: "14px" }}>
                {(kemResult as Record<string, string>).error ? <div style={{ color: "#fca5a5" }}>Encapsulation failed: {(kemResult as Record<string, string>).error}</div> : <>
                  <div style={{ fontSize: 12, color: "#22c55e", fontWeight: 600, marginBottom: 8 }}>✓ Encapsulation complete</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>Shared Secret (32 bytes):</div>
                  <div style={{ fontFamily: "monospace", fontSize: 11, color: "#0ea5e9", wordBreak: "break-all", marginBottom: 8 }}>{((kemResult as Record<string, string>).shared_secret ?? "").slice(0, 60)}…</div>
                  <div style={{ fontSize: 11, color: "#64748b" }}>Latency: {(kemResult as Record<string, number>).latency_ms ?? "?"}ms</div>
                </>}
              </div>
            )}
          </div>

          <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20 }}>Decapsulate</h2>
            <p style={{ fontSize: 13, color: "#64748b", marginBottom: 16 }}>
              After encapsulation, decapsulate using the recipient private key to recover the same shared secret.
            </p>
            <button
              onClick={doDecapsulate}
              disabled={!kemResult}
              style={{ background: "#0a1628", color: "#0ea5e9", border: "1px solid #0ea5e940", padding: "10px 24px", borderRadius: 8, fontWeight: 700, fontSize: 14, cursor: kemResult ? "pointer" : "not-allowed", opacity: kemResult ? 1 : 0.5, width: "100%" }}
            >
              Decapsulate (recover secret)
            </button>
            {decapResult && (
              <div style={{ marginTop: 16, background: "#080f20", border: "1px solid #22c55e30", borderRadius: 10, padding: "14px" }}>
                {(decapResult as Record<string, string>).error ? <div style={{ color: "#fca5a5" }}>Decapsulation failed: {(decapResult as Record<string, string>).error}</div> : <>
                  <div style={{ fontSize: 12, color: "#22c55e", fontWeight: 600, marginBottom: 8 }}>✓ Decapsulation successful</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>Recovered Shared Secret:</div>
                  <div style={{ fontFamily: "monospace", fontSize: 11, color: "#0ea5e9", wordBreak: "break-all" }}>{((decapResult as Record<string, string>).shared_secret ?? "").slice(0, 60)}…</div>
                  <div style={{ marginTop: 8, fontSize: 12, color: "#22c55e", fontWeight: 600 }}>{(kemResult as Record<string, string>)?.shared_secret === (decapResult as Record<string, string>)?.shared_secret ? "✓ Secrets match — KEM verified" : "✗ Secret mismatch"}</div>
                </>}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "sign" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20 }}>Sign Message</h2>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, color: "#94a3b8", display: "block", marginBottom: 6, fontWeight: 600 }}>SELECT SIGNING KEY</label>
              {sigKeys.length === 0 ? (
                <div style={{ color: "#fcd34d", fontSize: 13 }}>
                  {readOnly
                    ? "No active signing keys. This tenant is read-only — key generation is disabled. Provision a full tenant via POST /api/v1/tenants (x-provisioning-secret header) to generate keys."
                    : "No active SIG keys — generate one in Key Management first."}
                </div>
              ) : (
                <select
                  value={sigKey}
                  onChange={(e) => setSigKey(e.target.value)}
                  style={{ background: "#080f20", border: "1px solid #1a2d4a", color: "#e2e8f0", padding: "10px 14px", borderRadius: 8, fontSize: 13, width: "100%", fontFamily: "monospace" }}
                >
                  <option value="">Select a key…</option>
                  {sigKeys.map((k) => <option key={k.key_id} value={k.key_id}>{k.key_id}</option>)}
                </select>
              )}
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, color: "#94a3b8", display: "block", marginBottom: 6, fontWeight: 600 }}>MESSAGE</label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                style={{ background: "#080f20", border: "1px solid #1a2d4a", color: "#e2e8f0", padding: "10px 14px", borderRadius: 8, fontSize: 13, width: "100%", resize: "vertical", fontFamily: "monospace" }}
              />
            </div>
            <button
              onClick={doSign}
              disabled={!sigKey || sigLoading}
              style={{ background: "#8b5cf6", color: "white", border: "none", padding: "10px 24px", borderRadius: 8, fontWeight: 700, fontSize: 14, cursor: sigKey ? "pointer" : "not-allowed", opacity: sigKey ? 1 : 0.5, width: "100%" }}
            >
              {sigLoading ? "Signing…" : "✍️ Sign (Ed25519 + ML-DSA-65)"}
            </button>
            {sigResult && (
              <div style={{ marginTop: 16, background: "#080f20", border: "1px solid #8b5cf640", borderRadius: 10, padding: "14px" }}>
                {(sigResult as Record<string, string>).error ? <div style={{ color: "#fca5a5" }}>Signing failed: {(sigResult as Record<string, string>).error}</div> : <>
                  <div style={{ fontSize: 12, color: "#8b5cf6", fontWeight: 600, marginBottom: 8 }}>✓ Composite signature generated</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>Composite Signature:</div>
                  <div style={{ fontFamily: "monospace", fontSize: 11, color: "#8b5cf6", wordBreak: "break-all" }}>{((sigResult as Record<string, string>).signature ?? "").slice(0, 80)}…</div>
                  <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>Latency: {(sigResult as Record<string, number>).latency_ms ?? "?"}ms</div>
                </>}
              </div>
            )}
          </div>

          <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "24px" }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 20 }}>Verify Signature</h2>
            <p style={{ fontSize: 13, color: "#64748b", marginBottom: 16 }}>
              Composite verification: both Ed25519 AND ML-DSA-65 must verify independently.
            </p>
            <button
              onClick={doVerify}
              disabled={!sigResult || !(sigResult as Record<string, string>).signature}
              style={{ background: "#0a1628", color: "#0ea5e9", border: "1px solid #0ea5e940", padding: "10px 24px", borderRadius: 8, fontWeight: 700, fontSize: 14, cursor: sigResult ? "pointer" : "not-allowed", opacity: sigResult ? 1 : 0.5, width: "100%" }}
            >
              Verify Composite Signature
            </button>
            {verifyResult !== null && (
              <div style={{ marginTop: 16, background: "#080f20", border: `1px solid ${verifyResult ? "#22c55e" : "#ef4444"}30`, borderRadius: 10, padding: "14px" }}>
                {verifyResult ? (
                  <>
                    <div style={{ fontSize: 16, color: "#22c55e", fontWeight: 700, marginBottom: 8 }}>✓ VALID — Both signatures verified</div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>Ed25519 ✓ · ML-DSA-65 ✓</div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>Composite verification passed. Data integrity guaranteed.</div>
                  </>
                ) : (
                  <div style={{ fontSize: 16, color: "#ef4444", fontWeight: 700 }}>✗ INVALID — Verification failed</div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
