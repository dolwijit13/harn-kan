import { LocalizedError, type LocalizedText } from "./i18n";
import { compressReceiptImage } from "./image-compress";

/**
 * Sends a request to the app's API and returns the JSON of the response.
 * A failed request throws the server's message, or `failure` when the response has none.
 */
export async function sendRequest<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  failure: LocalizedText,
  body?: object
): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(url, {
    method,
    cache: "no-store",
    headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: isForm ? body : body && JSON.stringify(body),
  });
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    throw error ? new Error(error) : new LocalizedError(failure.th, failure.en);
  }
  return res.json() as Promise<T>;
}

/** Compresses a receipt image and attaches it to an expense. */
export async function uploadReceipt(expenseId: string, file: File): Promise<void> {
  const form = new FormData();
  form.append("file", await compressReceiptImage(file));
  await sendRequest(
    "POST",
    `/api/expenses/${expenseId}/receipt`,
    { th: "อัปโหลดสลิปไม่สำเร็จ", en: "Couldn't upload the receipt" },
    form
  );
}
