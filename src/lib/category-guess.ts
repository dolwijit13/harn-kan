import type { DEFAULT_CATEGORIES } from "@/db/seed";
import type { CategoryDTO, GroupDetailDTO } from "./types";

type CategorySlug = (typeof DEFAULT_CATEGORIES)[number]["slug"];

/** Lowercase words that point to a category. The longest word found in a description decides. */
const CATEGORY_WORDS: Record<Exclude<CategorySlug, "other">, readonly string[]> = {
  food: [
    "ข้าว", "อาหาร", "ก๋วยเตี๋ยว", "ก๋วยจั๊บ", "ส้มตำ", "ชาบู", "หมูกระทะ", "ปิ้งย่าง", "บุฟเฟ่ต์", "สุกี้",
    "ราเมง", "ซูชิ", "พิซซ่า", "ไก่ทอด", "ผัดไทย", "กะเพรา", "ต้มยำ", "ติ่มซำ", "ขนม", "เค้ก", "ไอติม", "ไอศกรีม",
    "มื้อเช้า", "มื้อเที่ยง", "มื้อเย็น", "สเต็ก", "หมูทอด", "โจ๊ก",
    "breakfast", "brunch", "lunch", "dinner", "supper", "food", "meal", "snack", "restaurant", "buffet",
    "shabu", "sukiyaki", "bbq", "ramen", "sushi", "omakase", "izakaya", "pizza", "burger", "steak", "noodle",
    "rice", "dessert", "cake", "ice cream", "bakery", "mcdonald", "mcdonald's", "kfc", "mk", "grabfood",
    "grab food", "lineman", "line man", "foodpanda",
  ],
  groceries: [
    "ของใช้", "ของสด", "ซุปเปอร์", "ซูเปอร์", "ตลาด", "ข้าวสาร", "ผลไม้", "ผักสด", "ไข่ไก่", "น้ำปลา", "น้ำมันพืช",
    "น้ำมันหอย", "ค่าน้ำดื่ม", "น้ำดื่ม", "ทิชชู่", "สบู่", "แชมพู", "ผงซักฟอก", "ยาสีฟัน", "โลตัส", "บิ๊กซี", "แม็คโคร", "ท็อปส์",
    "เซเว่น", "grocery", "groceries", "supermarket", "market", "fruit", "vegetable", "tops", "big c", "lotus",
    "lotus's", "makro", "villa market", "gourmet market", "7-11", "7-eleven", "7 eleven", "familymart",
    "lawson", "donki", "tissue", "detergent", "shampoo",
  ],
  coffee: [
    "กาแฟ", "คาเฟ่", "ชานม", "ชาเย็น", "ชาเขียว", "ชาไทย", "มัทฉะ", "โกโก้", "น้ำผลไม้", "เครื่องดื่ม", "เบียร์",
    "เหล้า", "ไวน์", "ค็อกเทล", "coffee", "cafe", "café", "latte", "americano", "cappuccino", "espresso",
    "matcha", "tea", "bubble tea", "juice", "smoothie", "drink", "beer", "wine", "cocktail", "bar", "pub",
    "starbucks", "amazon cafe", "cafe amazon",
  ],
  transport: [
    "แท็กซี่", "แกร็บ", "รถไฟฟ้า", "รถไฟ", "รถเมล์", "รถตู้", "รถทัวร์", "ค่ารถ", "วินมอเตอร์ไซค์", "มอเตอร์ไซค์", "น้ำมัน",
    "ค่าน้ำมัน", "เติมน้ำมัน", "ทางด่วน", "ที่จอดรถ", "ค่าจอดรถ", "จอดรถ", "ล้างรถ", "ซ่อมรถ", "ค่าเดินทาง", "taxi",
    "grab", "uber", "bolt", "bts", "mrt", "arl", "metro", "subway", "train", "bus", "gas", "petrol", "fuel",
    "gasoline", "parking", "toll", "easy pass", "car wash", "ferry",
  ],
  travel: [
    "เที่ยว", "ทริป", "ตั๋วเครื่องบิน", "เครื่องบิน", "โรงแรม", "รีสอร์ท", "วีซ่า", "เช่ารถ", "ประกันเดินทาง", "ซิมเน็ต",
    "trip", "travel", "flight", "airline", "hotel", "hostel", "resort", "airbnb", "agoda", "booking.com",
    "visa", "tour", "shinkansen", "car rental", "rental car", "esim", "airasia", "nok air",
  ],
  housing: [
    "ค่าเช่า", "ค่าห้อง", "ค่าบ้าน", "ค่าคอนโด", "ผ่อนบ้าน", "ผ่อนคอนโด", "ค่าส่วนกลาง", "ค่ามัดจำ", "ซ่อมบ้าน", "แม่บ้าน", "ทำความสะอาด",
    "ล้างแอร์", "rent", "mortgage", "condo", "apartment", "common fee", "maid", "cleaning",
  ],
  utilities: [
    "ค่าไฟ", "ค่าไฟฟ้า", "ค่าน้ำ", "ค่าน้ำประปา", "ค่าเน็ต", "เน็ตบ้าน", "อินเทอร์เน็ต", "อินเตอร์เน็ต", "ค่าโทรศัพท์", "ค่ามือถือ",
    "ค่าแก๊ส", "electric", "electricity", "water bill", "internet", "wifi", "wi-fi", "phone bill", "mobile bill",
    "gas bill", "utility", "utilities", "ais", "dtac", "3bb",
  ],
  shopping: [
    "ช้อปปิ้ง", "ช็อปปิ้ง", "เสื้อ", "กางเกง", "กระโปรง", "รองเท้า", "กระเป๋า", "เครื่องสำอาง", "หนังสือ", "ของขวัญ", "เฟอร์นิเจอร์",
    "ลาซาด้า", "ช้อปปี้", "shopping", "clothes", "shirt", "shoe", "bag", "cosmetics", "book", "gift",
    "furniture", "shopee", "lazada", "ikea", "uniqlo", "muji", "daiso", "amazon",
  ],
  entertainment: [
    "หนัง", "ดูหนัง", "ตั๋วหนัง", "โรงหนัง", "คอนเสิร์ต", "คาราโอเกะ", "เกม", "สวนสนุก", "พิพิธภัณฑ์", "สวนสัตว์", "โบว์ลิ่ง",
    "movie", "cinema", "concert", "karaoke", "game", "netflix", "spotify", "youtube", "disney", "disney+",
    "hbo", "museum", "zoo", "aquarium", "theme park", "bowling", "teamlab", "steam",
  ],
  health: [
    "หาหมอ", "ค่าหมอ", "หมอฟัน", "ทำฟัน", "โรงพยาบาล", "คลินิก", "ร้านยา", "ค่ายา", "ซื้อยา", "วิตามิน", "ฟิตเนส", "ยิม", "นวด",
    "วัคซีน", "ประกันสุขภาพ", "doctor", "dentist", "hospital", "clinic", "pharmacy", "medicine", "vitamin",
    "gym", "fitness", "yoga", "massage", "vaccine",
  ],
};

/** Shortest text that can match a part of a longer one. */
const MIN_PARTIAL_LENGTH = 3;

function normalize(text: string): string {
  return text.normalize("NFC").toLowerCase().trim().replace(/\s+/g, " ");
}

/** Reports whether the text has the word. A Latin word has to stand alone, with an optional plural "s". */
function hasWord(text: string, word: string): boolean {
  const isLatin = (char: string | undefined) => char !== undefined && /[a-z0-9]/.test(char);
  for (let start = text.indexOf(word); start !== -1; start = text.indexOf(word, start + 1)) {
    const end = start + word.length;
    const startsAlone = !isLatin(word[0]) || !isLatin(text[start - 1]);
    const next = text[end] === "s" ? text[end + 1] : text[end];
    const endsAlone = !isLatin(word[word.length - 1]) || !isLatin(next);
    if (startsAlone && endsAlone) return true;
  }
  return false;
}

/**
 * Returns the category that fits a description, or "Other" when nothing matches.
 * A past expense with the same description wins, then the longest past description or built-in word
 * inside the text, then a past description that has the text inside it.
 */
export function guessCategory(
  description: string,
  { categories, pastCategories }: Pick<GroupDetailDTO, "categories" | "pastCategories">
): CategoryDTO | undefined {
  const text = normalize(description);
  const past = pastCategories
    .map((p) => ({ word: normalize(p.description), id: p.categoryId }))
    .filter(({ word }) => word === text || word.length >= MIN_PARTIAL_LENGTH);
  const builtIn = categories.flatMap((c) =>
    (CATEGORY_WORDS[c.slug as keyof typeof CATEGORY_WORDS] ?? []).map((word) => ({ word, id: c.id }))
  );

  // The sort is stable, so on equal length a past description stays before a built-in word.
  const inside = [...past, ...builtIn]
    .sort((a, b) => b.word.length - a.word.length)
    .find(({ word }) => hasWord(text, word));
  const around =
    text.length >= MIN_PARTIAL_LENGTH ? past.find(({ word }) => hasWord(word, text)) : undefined;
  const id = (inside ?? around)?.id;

  return categories.find((c) => c.id === id) ?? categories.find((c) => c.slug === "other");
}
