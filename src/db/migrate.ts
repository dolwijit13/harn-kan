import fs from "fs";
import { neon } from "@neondatabase/serverless";
import { ensureDefaultCategories } from "./seed";

if (!process.env.DATABASE_URL && fs.existsSync(".env.local")) {
  process.loadEnvFile?.(".env.local");
}

async function run() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const sql = neon(databaseUrl);

  // Additive columns on existing expenses table
  await sql`ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "itemized_data" jsonb`;
  await sql`ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "has_receipt" boolean NOT NULL DEFAULT false`;
  await sql`ALTER TABLE "settlements" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone`;

  // Phase 2 & 3 tables (matching src/db/schema.ts)
  await sql`
    CREATE TABLE IF NOT EXISTS "expense_receipts" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "expense_id" uuid NOT NULL UNIQUE REFERENCES "expenses"("id") ON DELETE cascade,
      "mime_type" text NOT NULL,
      "file_size" integer NOT NULL,
      "original_name" text NOT NULL,
      "storage_key" text NOT NULL UNIQUE,
      "data_base64" text NOT NULL,
      "uploaded_by" uuid NOT NULL REFERENCES "users"("id") ON DELETE restrict,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS "expense_comments" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "expense_id" uuid NOT NULL REFERENCES "expenses"("id") ON DELETE cascade,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE restrict,
      "body" text NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS "activity_logs" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "group_id" uuid NOT NULL REFERENCES "groups"("id") ON DELETE cascade,
      "actor_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE restrict,
      "action" text NOT NULL,
      "entity_type" text NOT NULL,
      "entity_id" uuid NOT NULL,
      "summary" text NOT NULL,
      "metadata" jsonb,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS "recurring_expenses" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "group_id" uuid NOT NULL REFERENCES "groups"("id") ON DELETE cascade,
      "description" text NOT NULL,
      "original_amount" numeric(14, 2) NOT NULL,
      "original_currency" text NOT NULL,
      "paid_by" uuid NOT NULL REFERENCES "users"("id") ON DELETE restrict,
      "split_type" text DEFAULT 'equal' NOT NULL,
      "participants" jsonb NOT NULL,
      "category_id" uuid NOT NULL REFERENCES "categories"("id") ON DELETE restrict,
      "frequency" text DEFAULT 'monthly' NOT NULL,
      "next_run_date" date NOT NULL,
      "note" text,
      "is_active" boolean DEFAULT true NOT NULL,
      "created_by" uuid NOT NULL REFERENCES "users"("id") ON DELETE restrict,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    )
  `;

  await sql`ALTER TABLE "recurring_expenses" ADD COLUMN IF NOT EXISTS "anchor_day" integer`;
  await sql`UPDATE "recurring_expenses" SET "anchor_day" = EXTRACT(DAY FROM "next_run_date") WHERE "anchor_day" IS NULL`;
  await sql`ALTER TABLE "recurring_expenses" ALTER COLUMN "anchor_day" SET NOT NULL`;

  await sql`
    CREATE TABLE IF NOT EXISTS "push_subscriptions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "endpoint" text NOT NULL UNIQUE,
      "p256dh" text NOT NULL,
      "auth" text NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    )
  `;

  await sql`ALTER TABLE "push_subscriptions" ADD COLUMN IF NOT EXISTS "language" text NOT NULL DEFAULT 'th'`;

  // Indexes (idempotent)
  await sql`CREATE INDEX IF NOT EXISTS "idx_group_members_user_id" ON "group_members" ("user_id")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_expenses_group_active_date" ON "expenses" ("group_id", "deleted_at", "expense_date")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_expenses_group_category" ON "expenses" ("group_id", "category_id")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_expense_splits_expense_id" ON "expense_splits" ("expense_id")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_expense_splits_user_id" ON "expense_splits" ("user_id")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_expense_comments_expense_created" ON "expense_comments" ("expense_id", "created_at")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_activity_logs_group_created" ON "activity_logs" ("group_id", "created_at")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_recurring_group_active_next" ON "recurring_expenses" ("group_id", "is_active", "next_run_date")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_push_subscriptions_user_id" ON "push_subscriptions" ("user_id")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_settlements_group_settled" ON "settlements" ("group_id", "settled_at")`;

  await ensureDefaultCategories();

  const tables = await sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    ORDER BY table_name
  `;
  const expenseCols = await sql`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'expenses'
    ORDER BY ordinal_position
  `;

  console.log("Migration complete.");
  console.log("Tables:", tables.map((t) => String(t.table_name)).join(", "));
  console.log("expenses columns:", expenseCols.map((c) => String(c.column_name)).join(", "));
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Migration failed:", err instanceof Error ? err.message : "unknown error");
    process.exit(1);
  });
