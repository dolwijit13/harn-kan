import { z } from "zod";
import { CURRENCY_CODES } from "./currencies";

export const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((val) => CURRENCY_CODES.includes(val), {
    message: "ไม่รองรับสกุลเงินนี้",
  });

export const decimalAmountSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, "ใส่จำนวนเงินเป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง")
  .refine((val) => Number(val) > 0 && Number(val) <= 99_999_999.99, {
    message: "จำนวนเงินต้องอยู่ระหว่าง 0.01 ถึง 99,999,999.99",
  });

export const percentageZeroToHundredSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, "ใส่เปอร์เซ็นต์ 0 ถึง 100")
  .refine((val) => Number(val) >= 0 && Number(val) <= 100, {
    message: "เปอร์เซ็นต์ต้องอยู่ระหว่าง 0 ถึง 100",
  });

export const decimalRateSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,6})?$/, "ใส่เรตเป็นตัวเลขที่มากกว่า 0")
  .refine((val) => Number(val) > 0 && Number(val) <= 1_000_000, {
    message: "เรตต้องมากกว่า 0",
  });

export const splitValueSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,4})?$/, "ใส่ส่วนที่หารเป็นตัวเลข");

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "วันที่ไม่ถูกต้อง");

export const monthSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "เดือนไม่ถูกต้อง");

export const splitTypeSchema = z.enum([
  "equal",
  "exact",
  "percentage",
  "shares",
  "full_owed",
  "itemized",
]);

export const standardSplitTypeSchema = z.enum([
  "equal",
  "exact",
  "percentage",
  "shares",
  "full_owed",
]);

export const itemizedItemSchema = z.object({
  name: z.string().trim().min(1, "ใส่ชื่อรายการในบิล").max(80),
  amount: decimalAmountSchema,
  assignedUserIds: z.array(z.string().uuid()).min(1, "เลือกคนหารอย่างน้อย 1 คน"),
});

export const itemizedDataSchema = z.object({
  items: z.array(itemizedItemSchema).min(1, "เพิ่มรายการในบิลอย่างน้อย 1 รายการ").max(60),
  serviceChargePct: percentageZeroToHundredSchema.default("0"),
  vatPct: percentageZeroToHundredSchema.default("0"),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "กรุณาใส่ชื่อ").max(80).optional(),
  defaultCurrency: currencyCodeSchema.optional(),
});

export const createGroupSchema = z.object({
  name: z.string().trim().min(1, "กรุณาใส่ชื่อกลุ่ม").max(80),
  type: z.enum(["couple", "group"]).default("group"),
  defaultCurrency: currencyCodeSchema.default("THB"),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  defaultCurrency: currencyCodeSchema.optional(),
});

export const joinGroupSchema = z.object({
  inviteCode: z.string().trim().min(6).max(64).regex(/^[A-Za-z0-9_-]+$/),
});

export const expenseParticipantSchema = z.object({
  userId: z.string().uuid(),
  value: splitValueSchema.optional(),
});

export const createExpenseSchema = z
  .object({
    groupId: z.string().uuid(),
    description: z.string().trim().min(1, "กรุณาใส่ชื่อรายการ").max(120),
    originalAmount: decimalAmountSchema,
    originalCurrency: currencyCodeSchema,
    exchangeRate: decimalRateSchema.optional(),
    paidBy: z.string().uuid(),
    splitType: splitTypeSchema,
    categoryId: z.string().uuid(),
    expenseDate: isoDateSchema,
    note: z.string().trim().max(500).optional().nullable(),
    participants: z.array(expenseParticipantSchema).min(1).max(30),
    itemizedData: itemizedDataSchema.optional().nullable(),
  })
  .refine(
    (data) => data.splitType !== "itemized" || Boolean(data.itemizedData?.items.length),
    { message: "เพิ่มรายการในบิลอย่างน้อย 1 รายการ" }
  );

export const updateExpenseSchema = z
  .object({
    description: z.string().trim().min(1, "กรุณาใส่ชื่อรายการ").max(120),
    originalAmount: decimalAmountSchema,
    originalCurrency: currencyCodeSchema,
    exchangeRate: decimalRateSchema.optional(),
    paidBy: z.string().uuid(),
    splitType: splitTypeSchema,
    categoryId: z.string().uuid(),
    expenseDate: isoDateSchema,
    note: z.string().trim().max(500).optional().nullable(),
    participants: z.array(expenseParticipantSchema).min(1).max(30),
    itemizedData: itemizedDataSchema.optional().nullable(),
  })
  .refine(
    (data) => data.splitType !== "itemized" || Boolean(data.itemizedData?.items.length),
    { message: "เพิ่มรายการในบิลอย่างน้อย 1 รายการ" }
  );

export const createSettlementSchema = z
  .object({
    groupId: z.string().uuid(),
    fromUserId: z.string().uuid(),
    toUserId: z.string().uuid(),
    amountBase: decimalAmountSchema,
    settledAt: z.string().datetime().optional(),
    note: z.string().trim().max(300).optional().nullable(),
  })
  .refine((data) => data.fromUserId !== data.toUserId, {
    message: "คนโอนกับคนรับต้องเป็นคนละคน",
  });

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, "กรุณาเขียนคอมเมนต์").max(500),
});

export const recurringFrequencySchema = z.enum([
  "weekly",
  "biweekly",
  "monthly",
  "yearly",
]);

export const createRecurringSchema = z.object({
  groupId: z.string().uuid(),
  description: z.string().trim().min(1, "กรุณาใส่ชื่อรายการ").max(120),
  originalAmount: decimalAmountSchema,
  originalCurrency: currencyCodeSchema,
  paidBy: z.string().uuid(),
  splitType: standardSplitTypeSchema.default("equal"),
  participants: z.array(expenseParticipantSchema).min(1).max(30),
  categoryId: z.string().uuid(),
  frequency: recurringFrequencySchema.default("monthly"),
  nextRunDate: isoDateSchema,
  note: z.string().trim().max(500).optional().nullable(),
});

export const updateRecurringSchema = z.object({
  isActive: z.boolean().optional(),
  nextRunDate: isoDateSchema.optional(),
  frequency: recurringFrequencySchema.optional(),
  description: z.string().trim().min(1).max(120).optional(),
  originalAmount: decimalAmountSchema.optional(),
  note: z.string().trim().max(500).optional().nullable(),
});

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(1000).refine((url) => url.startsWith("https://"), {
    message: "Push endpoint must use HTTPS",
  }),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(6).max(200),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().url().max(1000),
});
