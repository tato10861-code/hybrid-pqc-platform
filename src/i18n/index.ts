import { ar } from "./ar";
import { de } from "./de";
import { en, type Dictionary } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { zh } from "./zh";
import { type Locale } from "./config";

const dictionaries: Record<Locale, Dictionary> = { en, ar, fr, es, de, zh };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}

export type { Dictionary };
export * from "./config";
