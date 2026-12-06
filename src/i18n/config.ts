export const locales = ["en", "ar"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const localeNames: Record<Locale, string> = { en: "English", ar: "العربية" };
export const localeDirection: Record<Locale, "ltr" | "rtl"> = { en: "ltr", ar: "rtl" };

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

// English keeps the unprefixed URLs; other locales live under /<locale>.
export function localePath(locale: Locale, path: string): string {
  const clean = path === "/" ? "" : path;
  return locale === defaultLocale ? (clean || "/") : `/${locale}${clean}`;
}

export function stripLocale(pathname: string): string {
  const match = pathname.match(/^\/(en|ar)(\/|$)/);
  if (!match) return pathname;
  const rest = pathname.slice(match[0].length - (match[2] ? 1 : 0));
  return rest || "/";
}
