import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";
import type { Language, LocalizedText } from "@/lib/i18n";

export interface ItemizedBillItem {
  name: string;
  amount: string;
  assignedUserIds: string[];
}

export interface ItemizedBillData {
  items: ItemizedBillItem[];
  serviceChargePct: string;
  vatPct: string;
}

export interface RecurringParticipant {
  userId: string;
  value?: string;
}

export type RecurringFrequency = "weekly" | "biweekly" | "monthly" | "yearly";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
  defaultCurrency: text("default_currency").notNull().default("THB"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: uuid("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => [
    primaryKey({ columns: [account.provider, account.providerAccountId] }),
  ]
);

export const sessions = pgTable("sessions", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: uuid("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationTokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (vt) => [primaryKey({ columns: [vt.identifier, vt.token] })]
);

export const groups = pgTable("groups", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  type: text("type").$type<"couple" | "group">().notNull().default("couple"),
  defaultCurrency: text("default_currency").notNull().default("THB"),
  inviteCode: text("invite_code").notNull().unique(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<"owner" | "member">().notNull().default("member"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (gm) => [
    primaryKey({ columns: [gm.groupId, gm.userId] }),
    index("idx_group_members_user_id").on(gm.userId),
  ]
);

export const categories = pgTable("categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  nameTh: text("name_th").notNull(),
  icon: text("icon").notNull(),
  color: text("color").notNull(),
  isDefault: boolean("is_default").notNull().default(true),
});

export type SplitType =
  | "equal"
  | "exact"
  | "percentage"
  | "shares"
  | "full_owed"
  | "itemized";

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    originalAmount: numeric("original_amount", { precision: 14, scale: 2 }).notNull(),
    originalCurrency: text("original_currency").notNull(),
    exchangeRate: numeric("exchange_rate", { precision: 16, scale: 6 }).notNull(),
    baseAmount: numeric("base_amount", { precision: 14, scale: 2 }).notNull(),
    baseCurrency: text("base_currency").notNull(),
    paidBy: uuid("paid_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    splitType: text("split_type").$type<SplitType>().notNull().default("equal"),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    expenseDate: date("expense_date", { mode: "string" }).notNull(),
    note: text("note"),
    itemizedData: jsonb("itemized_data").$type<ItemizedBillData | null>(),
    hasReceipt: boolean("has_receipt").notNull().default(false),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (e) => [
    index("idx_expenses_group_active_date").on(e.groupId, e.deletedAt, e.expenseDate),
    index("idx_expenses_group_category").on(e.groupId, e.categoryId),
  ]
);

export const expenseSplits = pgTable(
  "expense_splits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    owedAmountBase: numeric("owed_amount_base", { precision: 14, scale: 2 }).notNull(),
    shareValue: numeric("share_value", { precision: 14, scale: 4 }),
  },
  (es) => [
    index("idx_expense_splits_expense_id").on(es.expenseId),
    index("idx_expense_splits_user_id").on(es.userId),
  ]
);

export const expenseReceipts = pgTable("expense_receipts", {
  id: uuid("id").defaultRandom().primaryKey(),
  expenseId: uuid("expense_id")
    .notNull()
    .unique()
    .references(() => expenses.id, { onDelete: "cascade" }),
  mimeType: text("mime_type").notNull(),
  fileSize: integer("file_size").notNull(),
  originalName: text("original_name").notNull(),
  storageKey: text("storage_key").notNull().unique(),
  dataBase64: text("data_base64").notNull(),
  uploadedBy: uuid("uploaded_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const expenseComments = pgTable(
  "expense_comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (ec) => [index("idx_expense_comments_expense_created").on(ec.expenseId, ec.createdAt)]
);

export const activityLogs = pgTable(
  "activity_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    summary: text("summary").notNull(),
    /** The summary in every language, or null in a row that has only the Thai one. */
    metadata: jsonb("metadata").$type<LocalizedText>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (al) => [index("idx_activity_logs_group_created").on(al.groupId, al.createdAt)]
);

export const recurringExpenses = pgTable(
  "recurring_expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    originalAmount: numeric("original_amount", { precision: 14, scale: 2 }).notNull(),
    originalCurrency: text("original_currency").notNull(),
    paidBy: uuid("paid_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    splitType: text("split_type").$type<Exclude<SplitType, "itemized">>().notNull().default("equal"),
    participants: jsonb("participants").$type<RecurringParticipant[]>().notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    frequency: text("frequency").$type<RecurringFrequency>().notNull().default("monthly"),
    nextRunDate: date("next_run_date", { mode: "string" }).notNull(),
    /** Day of the month that monthly and yearly bills run on, clamped in shorter months. */
    anchorDay: integer("anchor_day").notNull(),
    note: text("note"),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (re) => [index("idx_recurring_group_active_next").on(re.groupId, re.isActive, re.nextRunDate)]
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    language: text("language").$type<Language>().default("th").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (ps) => [index("idx_push_subscriptions_user_id").on(ps.userId)]
);

export const settlements = pgTable(
  "settlements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    amountBase: numeric("amount_base", { precision: 14, scale: 2 }).notNull(),
    currency: text("currency").notNull(),
    settledAt: timestamp("settled_at", { withTimezone: true }).defaultNow().notNull(),
    note: text("note"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (s) => [index("idx_settlements_group_settled").on(s.groupId, s.settledAt)]
);

export const exchangeRates = pgTable(
  "exchange_rates",
  {
    rateDate: date("rate_date", { mode: "string" }).notNull(),
    fromCurrency: text("from_currency").notNull(),
    toCurrency: text("to_currency").notNull(),
    rate: numeric("rate", { precision: 16, scale: 6 }).notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (er) => [primaryKey({ columns: [er.rateDate, er.fromCurrency, er.toCurrency] })]
);
