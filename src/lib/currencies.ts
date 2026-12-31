export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  decimals: number;
}

export const SUPPORTED_CURRENCIES: readonly CurrencyInfo[] = [
  { code: "THB", symbol: "฿", name: "บาทไทย", decimals: 2 },
  { code: "JPY", symbol: "¥", name: "เยนญี่ปุ่น", decimals: 0 },
  { code: "USD", symbol: "$", name: "ดอลลาร์สหรัฐ", decimals: 2 },
  { code: "EUR", symbol: "€", name: "ยูโร", decimals: 2 },
  { code: "GBP", symbol: "£", name: "ปอนด์อังกฤษ", decimals: 2 },
  { code: "KRW", symbol: "₩", name: "วอนเกาหลีใต้", decimals: 0 },
  { code: "SGD", symbol: "S$", name: "ดอลลาร์สิงคโปร์", decimals: 2 },
  { code: "TWD", symbol: "NT$", name: "ดอลลาร์ไต้หวัน", decimals: 2 },
  { code: "HKD", symbol: "HK$", name: "ดอลลาร์ฮ่องกง", decimals: 2 },
  { code: "AUD", symbol: "A$", name: "ดอลลาร์ออสเตรเลีย", decimals: 2 },
  { code: "MYR", symbol: "RM", name: "ริงกิตมาเลเซีย", decimals: 2 },
  { code: "VND", symbol: "₫", name: "ดองเวียดนาม", decimals: 0 },
  { code: "CHF", symbol: "CHF", name: "ฟรังก์สวิส", decimals: 2 },
  { code: "CNY", symbol: "¥", name: "หยวนจีน", decimals: 2 },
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
      name: code.toUpperCase(),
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
