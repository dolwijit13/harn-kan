import type { LocalizedText } from "./i18n";

export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: LocalizedText;
  decimals: number;
}

export const SUPPORTED_CURRENCIES: readonly CurrencyInfo[] = [
  { code: "THB", symbol: "฿", name: { th: "บาทไทย", en: "Thai baht" }, decimals: 2 },
  { code: "JPY", symbol: "¥", name: { th: "เยนญี่ปุ่น", en: "Japanese yen" }, decimals: 0 },
  { code: "USD", symbol: "$", name: { th: "ดอลลาร์สหรัฐ", en: "US dollar" }, decimals: 2 },
  { code: "EUR", symbol: "€", name: { th: "ยูโร", en: "Euro" }, decimals: 2 },
  { code: "GBP", symbol: "£", name: { th: "ปอนด์อังกฤษ", en: "British pound" }, decimals: 2 },
  { code: "KRW", symbol: "₩", name: { th: "วอนเกาหลีใต้", en: "South Korean won" }, decimals: 0 },
  { code: "SGD", symbol: "S$", name: { th: "ดอลลาร์สิงคโปร์", en: "Singapore dollar" }, decimals: 2 },
  { code: "TWD", symbol: "NT$", name: { th: "ดอลลาร์ไต้หวัน", en: "Taiwan dollar" }, decimals: 2 },
  { code: "HKD", symbol: "HK$", name: { th: "ดอลลาร์ฮ่องกง", en: "Hong Kong dollar" }, decimals: 2 },
  {
    code: "AUD",
    symbol: "A$",
    name: { th: "ดอลลาร์ออสเตรเลีย", en: "Australian dollar" },
    decimals: 2,
  },
  { code: "MYR", symbol: "RM", name: { th: "ริงกิตมาเลเซีย", en: "Malaysian ringgit" }, decimals: 2 },
  { code: "VND", symbol: "₫", name: { th: "ดองเวียดนาม", en: "Vietnamese dong" }, decimals: 0 },
  { code: "CHF", symbol: "CHF", name: { th: "ฟรังก์สวิส", en: "Swiss franc" }, decimals: 2 },
  { code: "CNY", symbol: "¥", name: { th: "หยวนจีน", en: "Chinese yuan" }, decimals: 2 },
] as const;

export const CURRENCY_CODES = SUPPORTED_CURRENCIES.map((c) => c.code);

const CURRENCY_MAP = new Map<string, CurrencyInfo>(
  SUPPORTED_CURRENCIES.map((c) => [c.code, c])
);

export function isSupportedCurrency(code: string): boolean {
  return CURRENCY_MAP.has(code.toUpperCase());
}

export function getCurrencyInfo(code: string): CurrencyInfo {
  return (
    CURRENCY_MAP.get(code.toUpperCase()) ?? {
      code: code.toUpperCase(),
      symbol: code.toUpperCase(),
      name: { th: code.toUpperCase(), en: code.toUpperCase() },
      decimals: 2,
    }
  );
}

export function formatMoneyFromDecimal(
  decimalStr: string,
  currencyCode: string,
  options?: { showSign?: boolean }
): string {
  const info = getCurrencyInfo(currencyCode);
  const num = Number(decimalStr);
  if (!Number.isFinite(num)) return `${info.symbol}0`;

  const absNum = Math.abs(num);
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: info.decimals,
    maximumFractionDigits: info.decimals,
  }).format(absNum);

  const sign = num < 0 ? "-" : options?.showSign && num > 0 ? "+" : "";
  return `${sign}${info.symbol}${formatted}`;
}

export function formatMoneyFromCents(
  cents: number,
  currencyCode: string,
  options?: { showSign?: boolean }
): string {
  const isNegative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  const str = `${isNegative ? "-" : ""}${whole}.${frac}`;
  return formatMoneyFromDecimal(str, currencyCode, options);
}
