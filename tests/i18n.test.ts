import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { errorText, parseLanguage } from "@/lib/i18n";
import { calculateSplits } from "@/lib/money";
import { createCommentSchema, validationText } from "@/lib/validators";

function catchError(run: () => unknown): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }
  throw new Error("Expected an error");
}

function commentMessage(body: string): string {
  return (catchError(() => createCommentSchema.parse({ body })) as ZodError).issues[0].message;
}

describe("Languages", () => {
  it("uses Thai for a device with no choice or an unknown one", () => {
    expect([undefined, "fr", "th", "en"].map(parseLanguage)).toEqual(["th", "th", "th", "en"]);
  });

  it("gives a split error in both languages", () => {
    const err = catchError(() =>
      calculateSplits({
        baseAmountCents: 100,
        splitType: "equal",
        participants: [],
        paidByUserId: "a",
      })
    );
    expect(errorText(err, "th")).toBe("เลือกคนที่หารอย่างน้อย 1 คน");
    expect(errorText(err, "en")).toBe("Pick at least one person to split with");
  });

  it("gives a validation error in both languages, and a general one for Zod's own messages", () => {
    expect(validationText(commentMessage(""))).toEqual({
      th: "กรุณาเขียนคอมเมนต์",
      en: "Write a comment first",
    });
    expect(validationText(commentMessage("x".repeat(501))).th).toBe("ข้อมูลไม่ถูกต้อง");
  });
});
