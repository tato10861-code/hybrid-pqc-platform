import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, isLocale, localePath, type Locale } from "@/i18n";
import { LanguageSwitcher } from "@/i18n/LanguageSwitcher";

export const metadata = {
  title: "Platform overview | PQC Forge",
  description: "A 100-second overview of PQC Forge, a hybrid post-quantum cryptography platform built on NIST FIPS 203 and FIPS 204.",
};

const cueOrder = ["title", "threat", "standards", "product", "arch", "lifecycle", "controls", "api", "evidence", "roadmap", "close"] as const;

export default async function OverviewPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  const t = getDictionary(locale);
  const p = (path: string) => localePath(locale, path);

  return (
    <div style={{ background: "#060b18", color: "#e2e8f0", minHeight: "100vh" }}>
      <nav style={{ borderBottom: "1px solid #1a2d4a", padding: "0 2rem" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 }}>
          <Link href={p("/")} style={{ color: "#e2e8f0", textDecoration: "none", fontWeight: 700, fontSize: 18 }}>PQC Forge</Link>
          <div style={{ display: "flex", gap: 20, alignItems: "center" }}>
            <Link href={p("/docs")} style={{ color: "#94a3b8", textDecoration: "none", fontSize: 14 }}>{t.nav.docs}</Link>
            <LanguageSwitcher current={locale} />
            <Link href={p("/dashboard")} style={{ background: "#3b82f6", color: "white", padding: "8px 20px", borderRadius: 8, textDecoration: "none", fontSize: 14, fontWeight: 600 }}>{t.nav.dashboard} →</Link>
          </div>
        </div>
      </nav>

      <main style={{ maxWidth: 1100, margin: "0 auto", padding: "56px 2rem 96px" }}>
        <h1 style={{ fontSize: 40, fontWeight: 800, letterSpacing: "-0.02em", margin: "0 0 12px" }}>{t.overview.title}</h1>
        <p style={{ color: "#94a3b8", fontSize: 18, lineHeight: 1.6, margin: "0 0 32px", maxWidth: 760 }}>{t.overview.lead}</p>

        <video
          controls
          preload="metadata"
          poster="/video/poster.jpg"
          aria-label={t.overview.videoLabel}
          style={{ width: "100%", borderRadius: 16, border: "1px solid #1a2d4a", background: "#000" }}
        >
          <source src="/video/platform-overview.mp4" type="video/mp4" />
          <track kind="captions" src="/video/captions.en.vtt" srcLang="en" label="English" default={locale === "en"} />
          <track kind="captions" src="/video/captions.ar.vtt" srcLang="ar" label="العربية" default={locale === "ar"} />
          {t.overview.videoFallback}
        </video>
        <p style={{ color: "#64748b", fontSize: 13, marginTop: 10 }}>{t.overview.videoNote}</p>

        <h2 style={{ fontSize: 22, fontWeight: 700, margin: "48px 0 16px" }}>{t.overview.transcript}</h2>
        <ol style={{ color: "#cbd5e1", fontSize: 16, lineHeight: 1.7, paddingInlineStart: 22 }}>
          {cueOrder.map((key) => (
            <li key={key} style={{ marginBottom: 8 }}>{t.overview.cues[key]}</li>
          ))}
        </ol>

        <div style={{ marginTop: 48, display: "flex", gap: 16, flexWrap: "wrap" }}>
          <Link href={p("/dashboard")} style={{ background: "#3b82f6", color: "white", padding: "12px 26px", borderRadius: 10, textDecoration: "none", fontWeight: 700 }}>{t.overview.openDashboard}</Link>
          <Link href={p("/docs")} style={{ background: "#0c1526", color: "#e2e8f0", padding: "12px 26px", borderRadius: 10, textDecoration: "none", fontWeight: 600, border: "1px solid #1a2d4a" }}>{t.overview.readDocs}</Link>
        </div>
      </main>
    </div>
  );
}
