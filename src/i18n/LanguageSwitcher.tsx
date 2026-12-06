"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { localeNames, locales, localePath, stripLocale, type Locale } from "./config";
import { useI18n } from "./provider";

export function LanguageSwitcher({ current }: { current?: Locale }) {
  const { locale, t } = useI18n();
  const active = current ?? locale;
  const pathname = usePathname();
  const rest = stripLocale(pathname);

  return (
    <div role="group" aria-label={t.nav.language} style={{ display: "inline-flex", gap: 4, border: "1px solid #1a2d4a", borderRadius: 8, padding: 2 }}>
      {locales.map((code) => (
        <Link
          key={code}
          href={localePath(code, rest)}
          hrefLang={code}
          lang={code}
          aria-current={code === active ? "true" : undefined}
          style={{
            padding: "4px 10px",
            borderRadius: 6,
            fontSize: 12,
            fontWeight: 600,
            textDecoration: "none",
            color: code === active ? "#e2e8f0" : "#64748b",
            background: code === active ? "#1a2d4a" : "transparent",
          }}
        >
          {localeNames[code]}
        </Link>
      ))}
    </div>
  );
}
