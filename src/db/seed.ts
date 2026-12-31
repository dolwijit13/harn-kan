import fs from "fs";
import { getDb, type AppDatabase } from "./index";
import { categories } from "./schema";

export const DEFAULT_CATEGORIES = [
  { slug: "food", name: "Food & Dining", nameTh: "อาหาร", icon: "UtensilsCrossed", color: "#0F766E" },
  { slug: "groceries", name: "Groceries", nameTh: "ของใช้/ซุปเปอร์", icon: "ShoppingBasket", color: "#2D6A4F" },
  { slug: "coffee", name: "Coffee & Drinks", nameTh: "กาแฟ/เครื่องดื่ม", icon: "Coffee", color: "#9C6644" },
  { slug: "transport", name: "Transport", nameTh: "เดินทาง", icon: "Car", color: "#457B9D" },
  { slug: "travel", name: "Travel", nameTh: "ท่องเที่ยว", icon: "Plane", color: "#3D5A80" },
  { slug: "housing", name: "Housing & Rent", nameTh: "ที่พัก/ค่าเช่า", icon: "Home", color: "#6D597A" },
  { slug: "utilities", name: "Utilities", nameTh: "ค่าน้ำ/ไฟ/เน็ต", icon: "Zap", color: "#B5838D" },
  { slug: "shopping", name: "Shopping", nameTh: "ช้อปปิ้ง", icon: "ShoppingBag", color: "#C2410C" },
  { slug: "entertainment", name: "Entertainment", nameTh: "บันเทิง", icon: "Film", color: "#B08968" },
  { slug: "health", name: "Health", nameTh: "สุขภาพ", icon: "HeartPulse", color: "#52796F" },
  { slug: "other", name: "Other", nameTh: "อื่นๆ", icon: "Receipt", color: "#78716C" },
] as const;

let categoriesSeededInProcess = false;

export async function ensureDefaultCategories(db: AppDatabase = getDb()): Promise<void> {
  if (categoriesSeededInProcess) return;
  await db
    .insert(categories)
    .values(
      DEFAULT_CATEGORIES.map((c) => ({
        slug: c.slug,
        name: c.name,
        nameTh: c.nameTh,
        icon: c.icon,
        color: c.color,
        isDefault: true,
      }))
    )
    .onConflictDoNothing({ target: categories.slug });
  categoriesSeededInProcess = true;
}

const isDirectCli =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  process.argv[1].endsWith("seed.ts");

if (isDirectCli) {
  if (!process.env.DATABASE_URL && fs.existsSync(".env.local")) {
    process.loadEnvFile?.(".env.local");
  }
  ensureDefaultCategories()
    .then(() => {
      console.log("Seeded default categories successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Failed to seed database:", err);
      process.exit(1);
    });
}
