import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Geist, Geist_Mono, Noto_Sans_Arabic } from "next/font/google";
import "../globals.css";
import { isLocale, localeDirection, locales, type Locale } from "@/i18n";
import { I18nProvider } from "@/i18n/provider";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const notoArabic = Noto_Sans_Arabic({ variable: "--font-arabic", subsets: ["arabic"], weight: ["400", "500", "600", "700", "800"] });

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const locale: Locale = isLocale(lang) ? lang : "en";
  const titles: Record<Locale, string> = {
    en: "PQC Forge — Hybrid Post-Quantum Cryptography Platform",
    ar: "PQC Forge — منصة التشفير الهجين لمرحلة ما بعد الكم",
    fr: "PQC Forge — Plateforme de cryptographie post-quantique hybride",
    es: "PQC Forge — Plataforma de criptografía poscuántica híbrida",
    de: "PQC Forge — Hybride Post-Quanten-Kryptografie-Plattform",
    zh: "PQC Forge — 混合后量子密码平台",
  };
  return {
    title: titles[locale],
    description: "Enterprise hybrid post-quantum cryptography: ML-KEM-768 and ML-DSA-65 (NIST FIPS 203 and FIPS 204) layered over X25519 and Ed25519, with multi-tenant key management.",
    keywords: ["post-quantum cryptography", "ML-KEM", "ML-DSA", "hybrid PQC", "quantum-safe", "FIPS 203", "FIPS 204"],
    alternates: {
      languages: { en: "/", ar: "/ar" },
    },
  };
}

export default async function LangLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  return (
    <html
      lang={locale}
      dir={localeDirection[locale]}
      className={`${geistSans.variable} ${geistMono.variable} ${notoArabic.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <I18nProvider locale={locale}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
