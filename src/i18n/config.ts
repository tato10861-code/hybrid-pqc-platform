export const locales = ["en", "ar", "fr", "es", "de", "zh"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const localeNames: Record<Locale, string> = {
  en: "English",
  ar: "العربية",
  fr: "Français",
  es: "Español",
  de: "Deutsch",
  zh: "简体中文",
};
export const localeDirection: Record<Locale, "ltr" | "rtl"> = { en: "ltr", ar: "rtl", fr: "ltr", es: "ltr", de: "ltr", zh: "ltr" };

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

// English keeps the unprefixed URLs; other locales live under /<locale>.
export function localePath(locale: Locale, path: string): string {
  const clean = path === "/" ? "" : path;
  return locale === defaultLocale ? (clean || "/") : `/${locale}${clean}`;
}

export function stripLocale(pathname: string): string {
  const first = pathname.split("/")[1] ?? "";
  if (!isLocale(first)) return pathname;
  const rest = pathname.slice(first.length + 1);
  return rest === "" || rest === "/" ? "/" : rest;
}
