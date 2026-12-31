import path from "path";
import crypto from "crypto";
import { LocalizedError } from "./i18n";

const MAX_RECEIPT_BYTES = 2 * 1024 * 1024; // 2 MB

export interface ValidatedReceipt {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  extension: "jpg" | "png" | "webp";
  fileSize: number;
  sanitizedOriginalName: string;
  storageKey: string;
  dataBase64: string;
}

function detectImageMimeByMagicBytes(
  buf: Buffer
): { mimeType: "image/jpeg" | "image/png" | "image/webp"; extension: "jpg" | "png" | "webp" } | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: "image/png", extension: "png" };
  }

  // WebP: RIFF....WEBP
  const riff = buf.subarray(0, 4).toString("ascii");
  const webp = buf.subarray(8, 12).toString("ascii");
  if (riff === "RIFF" && webp === "WEBP") {
    return { mimeType: "image/webp", extension: "webp" };
  }

  return null;
}

/**
 * Validate receipt image strictly by size and magic bytes (never trusts client MIME or extension).
 * TODO(security): Integrate antivirus scanning and move storage to Cloudflare R2 / S3
 * once receipt volume grows beyond small household usage.
 */
export function validateReceiptUpload(params: {
  buffer: Buffer;
  originalName: string;
  maxBytes?: number;
}): ValidatedReceipt {
  const { buffer, originalName, maxBytes = MAX_RECEIPT_BYTES } = params;

  if (!buffer || buffer.length === 0) {
    throw new LocalizedError("ไฟล์นี้ว่างเปล่า", "This file is empty");
  }
  if (buffer.length > maxBytes) {
    const limit = `${Math.floor(maxBytes / (1024 * 1024))} MB`;
    throw new LocalizedError(`รูปสลิปต้องเล็กกว่า ${limit}`, `The receipt photo must be under ${limit}`);
  }

  const detected = detectImageMimeByMagicBytes(buffer);
  if (!detected) {
    throw new LocalizedError(
      "ใช้ได้เฉพาะรูป JPEG, PNG หรือ WebP",
      "Only JPEG, PNG or WebP photos work"
    );
  }

  const base = path.basename(originalName || `receipt.${detected.extension}`);
  const safeBase = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || `receipt.${detected.extension}`;
  const storageKey = `${crypto.randomUUID()}.${detected.extension}`;

  return {
    mimeType: detected.mimeType,
    extension: detected.extension,
    fileSize: buffer.length,
    sanitizedOriginalName: safeBase,
    storageKey,
    dataBase64: buffer.toString("base64"),
  };
}
