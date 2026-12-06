"use client";

import { createContext, useContext, type ReactNode } from "react";
import { getDictionary } from "./index";
import { localeDirection, type Locale } from "./config";
import type { Dictionary } from "./en";

type I18nValue = { locale: Locale; dir: "ltr" | "rtl"; t: Dictionary };

const I18nContext = createContext<I18nValue | null>(null);

// Only the locale string crosses the server/client boundary; dictionaries hold functions and load on the client.
export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <I18nContext.Provider value={{ locale, dir: localeDirection[locale], t: getDictionary(locale) }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}
