export type Language = "th" | "en";

/** Text in every language the app has. */
export type LocalizedText = Record<Language, string>;

/** Picks between a Thai and an English text. */
export type PickText = (th: string, en: string) => string;

export const PICK_TEXT: Record<Language, PickText> = {
  th: (th) => th,
  en: (_th, en) => en,
};

export const LANGUAGE_COOKIE = "language";

/** Reads a stored language, with Thai for a missing or unknown value. */
export function parseLanguage(value: string | undefined): Language {
  return value === "en" ? "en" : "th";
}

/** Error with a message for the member to read. */
export class LocalizedError extends Error {
  readonly text: LocalizedText;

  constructor(th: string, en: string) {
    super(en);
    this.text = { th, en };
  }
}

/** Returns the message of a caught error in one language. */
export function errorText(err: unknown, language: Language): string {
  if (err instanceof LocalizedError) return err.text[language];
  return err instanceof Error ? err.message : String(err);
}
