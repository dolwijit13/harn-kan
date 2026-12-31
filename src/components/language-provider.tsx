"use client";

import { createContext, useContext } from "react";
import { PICK_TEXT, type Language } from "@/lib/i18n";

const LanguageContext = createContext<Language>("th");

export const LanguageProvider = LanguageContext.Provider;

/** Returns the language of the page and `t`, which picks between a Thai and an English text. */
export function useLanguage() {
  const language = useContext(LanguageContext);
  return { language, t: PICK_TEXT[language] };
}
