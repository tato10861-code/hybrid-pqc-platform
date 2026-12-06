import Link from "next/link";

export const metadata = {
  title: "Platform overview | PQC Forge",
  description: "A 100-second overview of PQC Forge, a hybrid post-quantum cryptography platform built on NIST FIPS 203 and FIPS 204.",
};

export default function OverviewPage() {
  return (
    <div style={{ background: "#060b18", color: "#e2e8f0", minHeight: "100vh" }}>
      <nav style={{ borderBottom: "1px solid #1a2d4a", padding: "0 2rem" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 }}>
          <Link href="/" style={{ color: "#e2e8f0", textDecoration: "none", fontWeight: 700, fontSize: 18 }}>PQC Forge</Link>
          <div style={{ display: "flex", gap: 24, alignItems: "center" }}>
            <Link href="/docs" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 14 }}>Docs</Link>
            <Link href="/keys" style={{ background: "#3b82f6", color: "white", padding: "8px 20px", borderRadius: 8, textDecoration: "none", fontSize: 14, fontWeight: 600 }}>Dashboard →</Link>
          </div>
        </div>
      </nav>

      <main style={{ maxWidth: 1100, margin: "0 auto", padding: "56px 2rem 96px" }}>
        <h1 style={{ fontSize: 40, fontWeight: 800, letterSpacing: "-0.02em", margin: "0 0 12px" }}>Platform overview</h1>
        <p style={{ color: "#94a3b8", fontSize: 18, lineHeight: 1.6, margin: "0 0 32px", maxWidth: 760 }}>
          How PQC Forge protects long-lived data with hybrid post-quantum cryptography: the threat, the design, the controls, and the engineering evidence behind them.
        </p>

        <video
          controls
          preload="metadata"
          poster="/video/poster.jpg"
          aria-label="PQC Forge platform overview video"
          style={{ width: "100%", borderRadius: 16, border: "1px solid #1a2d4a", background: "#000" }}
        >
          <source src="/video/platform-overview.mp4" type="video/mp4" />
          <track kind="captions" src="/video/captions.en.vtt" srcLang="en" label="English" default />
          Your browser does not support embedded video. The transcript is below.
        </video>

        <h2 style={{ fontSize: 22, fontWeight: 700, margin: "48px 0 16px" }}>Transcript</h2>
        <ol style={{ color: "#cbd5e1", fontSize: 16, lineHeight: 1.7, paddingLeft: 22 }}>
          <li><strong>Title.</strong> PQC Forge is an enterprise platform for hybrid post-quantum cryptography. Here is how it works, and why it matters now.</li>
          <li><strong>Threat.</strong> Adversaries can record encrypted traffic today and decrypt it later, once a cryptographically relevant quantum computer exists. Data with long-term value is already at risk.</li>
          <li><strong>Standards.</strong> PQC Forge combines the NIST standards ML-KEM-768 for key exchange and ML-DSA-65 for signatures with the proven classical algorithms X25519 and Ed25519. The hybrid design stays secure while either family remains unbroken.</li>
          <li><strong>Product.</strong> The platform gives developers and security teams a single API for key exchange, signing, and key lifecycle management.</li>
          <li><strong>Arch.</strong> Every request is authenticated to a tenant, rate-limited, and audited. Private keys are sealed with AES-256-GCM before they reach the database.</li>
          <li><strong>Lifecycle.</strong> Keys move through a managed lifecycle. Rotation issues the replacement before demoting the old key, and revocation blocks private-key access immediately.</li>
          <li><strong>Controls.</strong> Security is designed in. Private keys are sealed at rest, API keys are stored only as keyed digests, and private material is never returned by the API. Every record is tenant-scoped, and production fails closed when a required secret is missing.</li>
          <li><strong>Api.</strong> Integration is a few REST calls. Here, a signature verifies, and a tampered message is rejected.</li>
          <li><strong>Evidence.</strong> Engineering quality is measured continuously. Unit, database, and post-quantum test suites, static analysis, container scanning, and software bills of materials all run in CI on every change.</li>
          <li><strong>Roadmap.</strong> We are transparent about where we are. The core platform is built and tested. Next: an independent security review, hardened production key management, and a clear path to third-party validation. We make no certification claims until they are earned.</li>
          <li><strong>Close.</strong> Explore the platform, the code, and the documentation today.</li>
        </ol>

        <div style={{ marginTop: 48, display: "flex", gap: 16, flexWrap: "wrap" }}>
          <Link href="/keys" style={{ background: "#3b82f6", color: "white", padding: "12px 26px", borderRadius: 10, textDecoration: "none", fontWeight: 700 }}>Open dashboard →</Link>
          <Link href="/docs" style={{ background: "#0c1526", color: "#e2e8f0", padding: "12px 26px", borderRadius: 10, textDecoration: "none", fontWeight: 600, border: "1px solid #1a2d4a" }}>Read the API docs</Link>
        </div>
      </main>
    </div>
  );
}
