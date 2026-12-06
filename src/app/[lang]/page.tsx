import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, isLocale, localePath, type Locale } from "@/i18n";
import { LanguageSwitcher } from "@/i18n/LanguageSwitcher";

export default async function LandingPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  const t = getDictionary(locale);
  const p = (path: string) => localePath(locale, path);

  const features = [
    { icon: "🔐", ...t.landing.features.kem },
    { icon: "✍️", ...t.landing.features.sig },
    { icon: "🔑", ...t.landing.features.lifecycle },
    { icon: "🏢", ...t.landing.features.tenancy },
    { icon: "📋", ...t.landing.features.audit },
    { icon: "🛡️", ...t.landing.features.hndl },
  ];
  const stats = [
    { label: t.landing.stats.securityLevel, value: "3", unit: t.landing.stats.securityUnit },
    { label: t.landing.stats.kemKey, value: "1216", unit: t.landing.stats.bytes },
    { label: t.landing.stats.sigKey, value: "1984", unit: t.landing.stats.bytes },
    { label: t.landing.stats.secret, value: "256", unit: t.landing.stats.bits },
  ];

  return (
    <div style={{ background: "#060b18", color: "#e2e8f0", minHeight: "100vh" }}>
      <nav style={{ borderBottom: "1px solid #1a2d4a", padding: "0 2rem" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 36, height: 36, background: "linear-gradient(135deg, #3b82f6, #0ea5e9)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>🔐</div>
            <span style={{ fontWeight: 700, fontSize: 18, letterSpacing: "-0.02em" }}>PQC Forge</span>
            <span style={{ background: "#1a2d4a", color: "#0ea5e9", fontSize: 11, padding: "2px 8px", borderRadius: 4, fontWeight: 600 }}>v1.0</span>
          </div>
          <div style={{ display: "flex", gap: 20, alignItems: "center" }}>
            <Link href={p("/overview")} style={{ color: "#94a3b8", textDecoration: "none", fontSize: 14 }}>{t.nav.overview}</Link>
            <Link href={p("/docs")} style={{ color: "#94a3b8", textDecoration: "none", fontSize: 14 }}>{t.nav.docs}</Link>
            <LanguageSwitcher current={locale} />
            <Link href={p("/dashboard")} style={{ background: "#3b82f6", color: "white", padding: "8px 20px", borderRadius: 8, textDecoration: "none", fontSize: 14, fontWeight: 600 }}>{t.nav.dashboard} →</Link>
          </div>
        </div>
      </nav>

      <section style={{ padding: "100px 2rem 80px", textAlign: "center", maxWidth: 1200, margin: "0 auto" }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 100, padding: "6px 16px", marginBottom: 32, fontSize: 13, color: "#0ea5e9" }}>
          <span style={{ width: 8, height: 8, background: "#22c55e", borderRadius: "50%", display: "inline-block" }}></span>
          {t.landing.badge}
        </div>
        <h1 style={{ fontSize: "clamp(2.5rem, 6vw, 4.5rem)", fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.03em", marginBottom: 24 }}>
          {t.landing.titleLine1}<br />
          <span style={{ background: "linear-gradient(135deg, #3b82f6, #0ea5e9)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
            {t.landing.titleLine2}
          </span>
        </h1>
        <p style={{ fontSize: 20, color: "#94a3b8", maxWidth: 640, margin: "0 auto 48px", lineHeight: 1.7 }}>
          {t.landing.subtitle}
        </p>
        <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
          <Link href={p("/dashboard")} style={{ background: "#3b82f6", color: "white", padding: "14px 32px", borderRadius: 10, textDecoration: "none", fontWeight: 700, fontSize: 16 }}>
            {t.nav.openDashboard}
          </Link>
          <Link href="/api/health" style={{ background: "#0c1526", color: "#e2e8f0", padding: "14px 32px", borderRadius: 10, textDecoration: "none", fontWeight: 600, fontSize: 16, border: "1px solid #1a2d4a" }}>
            {t.landing.apiHealth}
          </Link>
        </div>
      </section>

      <section style={{ padding: "0 2rem 80px", maxWidth: 1200, margin: "0 auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
          {stats.map((s) => (
            <div key={s.label} style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 12, padding: "24px", textAlign: "center" }}>
              <div style={{ fontSize: 36, fontWeight: 800, color: "#3b82f6", letterSpacing: "-0.03em" }}>{s.value}</div>
              <div style={{ fontSize: 12, color: "#0ea5e9", fontWeight: 600, marginBottom: 4 }}>{s.unit}</div>
              <div style={{ fontSize: 13, color: "#64748b" }}>{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      <section style={{ padding: "0 2rem 80px", maxWidth: 1200, margin: "0 auto" }}>
        <h2 style={{ textAlign: "center", fontSize: 32, fontWeight: 700, marginBottom: 48, letterSpacing: "-0.02em" }}>
          {t.landing.featuresTitle}
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20 }}>
          {features.map((f) => (
            <div key={f.title} style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 16, padding: "28px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, gap: 12 }}>
                <span style={{ fontSize: 28 }}>{f.icon}</span>
                <span style={{ background: "#0a1628", border: "1px solid #1a2d4a", color: "#0ea5e9", fontSize: 11, padding: "3px 10px", borderRadius: 6, fontWeight: 600 }}>{f.badge}</span>
              </div>
              <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 8, letterSpacing: "-0.01em" }}>{f.title}</h3>
              <p style={{ fontSize: 14, color: "#64748b", lineHeight: 1.7 }}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section style={{ padding: "0 2rem 100px", maxWidth: 900, margin: "0 auto" }}>
        <h2 style={{ textAlign: "center", fontSize: 28, fontWeight: 700, marginBottom: 32 }}>{t.landing.quickStart.title}</h2>
        <div dir="ltr" style={{ background: "#0a1020", border: "1px solid #1a2d4a", borderRadius: 16, padding: "32px", fontFamily: "monospace", fontSize: 13, lineHeight: 2, textAlign: "left" }}>
          <div style={{ color: "#64748b" }}>{t.landing.quickStart.step1}</div>
          <div><span style={{ color: "#0ea5e9" }}>POST</span> <span style={{ color: "#22c55e" }}>/api/v1/tenants</span> <span style={{ color: "#94a3b8" }}>{`{"name": "My Org"}`}</span></div>
          <br />
          <div style={{ color: "#64748b" }}>{t.landing.quickStart.step2}</div>
          <div><span style={{ color: "#0ea5e9" }}>POST</span> <span style={{ color: "#22c55e" }}>/api/v1/keys</span> <span style={{ color: "#94a3b8" }}>X-API-Key: pqc_live_...</span></div>
          <div style={{ paddingLeft: 20, color: "#94a3b8" }}>{`{"key_type":"kem","algo_suite":"hybrid-kem-x25519-mlkem768"}`}</div>
          <br />
          <div style={{ color: "#64748b" }}>{t.landing.quickStart.step3}</div>
          <div><span style={{ color: "#0ea5e9" }}>POST</span> <span style={{ color: "#22c55e" }}>/api/v1/crypto/encapsulate</span></div>
          <div style={{ paddingLeft: 20, color: "#94a3b8" }}>{`{"key_id": "key_..."}`}</div>
          <br />
          <div style={{ color: "#64748b" }}>{t.landing.quickStart.response}</div>
        </div>
      </section>

      <footer style={{ borderTop: "1px solid #1a2d4a", padding: "32px 2rem", textAlign: "center", color: "#64748b", fontSize: 13 }}>
        <div>{t.landing.footer.line1}</div>
        <div style={{ marginTop: 8 }}>{t.landing.footer.line2}</div>
      </footer>
    </div>
  );
}
