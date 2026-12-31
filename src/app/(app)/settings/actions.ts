"use server";

import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, parseLanguage, type Language } from "@/lib/i18n";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Saves the language of this device, which renders the open page again in that language. */
export async function saveLanguage(language: Language): Promise<void> {
  (await cookies()).set(LANGUAGE_COOKIE, parseLanguage(language), {
    maxAge: ONE_YEAR_SECONDS,
    sameSite: "lax",
  });
}
