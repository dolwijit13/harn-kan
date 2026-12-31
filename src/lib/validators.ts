import { z } from "zod";
import { CURRENCY_CODES } from "./currencies";

export const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((val) => CURRENCY_CODES.includes(val), {
    message: "Unsupported currency code",
  });

export const decimalAmountSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, "Enter a valid positive amount (up to 2 decimal places)")
  .refine((val) => Number(val) > 0 && Number(val) <= 99_999_999.99, {
    message: "Amount must be between 0.01 and 99,999,999.99",
  });

export const decimalRateSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,6})?$/, "Enter a valid positive exchange rate")
  .refine((val) => Number(val) > 0 && Number(val) <= 1_000_000, {
    message: "Exchange rate must be greater than zero",
  });

export const splitValueSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,4})?$/, "Enter a valid numeric split value");

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

export const monthSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must be YYYY-MM");

export const splitTypeSchema = z.enum([
  "equal",
  "exact",
  "percentage",
  "shares",
  "full_owed",
]);

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80).optional(),
  defaultCurrency: currencyCodeSchema.optional(),
});

export const createGroupSchema = z.object({
  name: z.string().trim().min(1, "Group name is required").max(80),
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

export const createExpenseSchema = z.object({
  groupId: z.string().uuid(),
  description: z.string().trim().min(1, "Description is required").max(120),
  originalAmount: decimalAmountSchema,
  originalCurrency: currencyCodeSchema,
  exchangeRate: decimalRateSchema.optional(),
  paidBy: z.string().uuid(),
  splitType: splitTypeSchema,
  categoryId: z.string().uuid(),
  expenseDate: isoDateSchema,
  note: z.string().trim().max(500).optional().nullable(),
  participants: z.array(expenseParticipantSchema).min(1).max(30),
});

export const updateExpenseSchema = createExpenseSchema.omit({ groupId: true });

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
    message: "Payer and recipient must be different members",
  });
