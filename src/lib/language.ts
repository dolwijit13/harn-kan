import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, parseLanguage, type Language } from "./i18n";

/** Returns the language picked on the device that sent the request. */
export async function getLanguage(): Promise<Language> {
  return parseLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);
}
