import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "@/db/seed";
import { guessCategory } from "@/lib/category-guess";

const categories = DEFAULT_CATEGORIES.map((c) => ({ ...c, id: c.slug }));

function guess(description: string, past: Array<[string, string]> = []) {
  const pastCategories = past.map(([text, categoryId]) => ({ description: text, categoryId }));
  return guessCategory(description, { categories, pastCategories })?.slug;
}

describe("guessCategory", () => {
  it.each([
    ["Dinner", "food"],
    ["ข้าวเย็น", "food"],
    ["ชาบู 4 อย่าง", "food"],
    ["กาแฟ", "coffee"],
    ["Grab ไปสนามบิน", "transport"],
    ["Movies with Fah", "entertainment"],
    ["Teatime tea", "coffee"],
    ["Theme  park", "entertainment"],
    ["ค่าเช่าคอนโด", "housing"],
    ["", "other"],
    ["ทดสอบ", "other"],
  ])("finds the built-in word in %j", (description, slug) => {
    expect(guess(description)).toBe(slug);
  });

  it.each([
    ["น้ำมันรถ", "transport"],
    ["ค่าน้ำมัน", "transport"],
    ["ค่าน้ำ", "utilities"],
    ["ข้าวสาร", "groceries"],
    ["หนังสือ", "shopping"],
    ["รถไฟ", "transport"],
    ["Grab food", "food"],
  ])("lets the longest word decide in %j", (description, slug) => {
    expect(guess(description)).toBe(slug);
  });

  it.each(["Barber", "Teacher", "Price"])("ignores a Latin word inside %j", (description) => {
    expect(guess(description)).toBe("other");
  });

  it("lets a past expense win over a built-in word", () => {
    expect(guess("dinner ", [["Dinner", "entertainment"]])).toBe("entertainment");
  });

  it("uses the newest of two past expenses", () => {
    expect(guess("ป้าแดง", [["ป้าแดง", "food"], ["ป้าแดง", "coffee"]])).toBe("food");
  });

  it("finds a past description inside a longer text and the reverse", () => {
    const past: Array<[string, string]> = [["ร้านป้าแดง", "food"]];
    expect(guess("ร้านป้าแดง สาขา 2", past)).toBe("food");
    expect(guess("ป้า", past)).toBe("food");
  });

  it("lets a built-in word win over a longer past description", () => {
    expect(guess("dinner", [["Dinner show", "entertainment"]])).toBe("food");
  });

  it("ignores a part that is too short to mean anything", () => {
    expect(guess("ป้า", [["ป้", "food"]])).toBe("other");
    expect(guess("ป้", [["ป้าแดง", "food"]])).toBe("other");
    expect(guess("ป้", [["ป้", "food"]])).toBe("food");
  });
});
