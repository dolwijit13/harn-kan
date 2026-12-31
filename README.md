# Harn-Kan (หารกัน)

Couple-first, multi-currency expense-splitting Web App (PWA for iOS & Android) inspired by Splitwise.

Built with **Next.js 15 (App Router, TypeScript)**, **Neon PostgreSQL**, **Drizzle ORM**, **Auth.js v5 (Google OAuth)**, **Tailwind CSS**, and **Recharts**.

## Phase 1 MVP Features

* **Google Authentication** (`Auth.js v5` + persistent `HttpOnly` database session)
* **User Settings & Default Currency** (pre-selected when logging expenses, light/dark/system theme)
* **Couple Space & Groups** (1-on-1 starter space + create Trip/Group spaces + shareable invite links)
* **Add / Edit / Soft-Delete Expenses** (description, date, category, payer, note)
* **5 Split Modes**: `Equal`, `Exact`, `Percentage`, `Shares`, `100% Owed` (exact integer-cent math with deterministic remainder allocation)
* **Multi-Currency + FX Snapshot**: auto-fetches historical ECB rates via Frankfurter API (cached in DB) with manual rate override for YouTrip/credit card rates
* **Net Balance & Settle Up**: full/partial settlements stored separately so they never inflate monthly spending analytics
* **Monthly Analytics**: Household total, My Share vs Partner Share, MoM % change, Category Donut Chart, 6M/12M Trend Bar Chart
* **Mobile-First PWA**: installable on iOS Safari & Android Chrome (`manifest.webmanifest` + static Service Worker)

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example`:
   ```bash
   cp .env.example .env.local
   ```
   Fill in:
   * `DATABASE_URL` — Neon PostgreSQL connection string (`?sslmode=require`)
   * `AUTH_SECRET` — generate via `openssl rand -base64 32`
   * `AUTH_GOOGLE_ID` & `AUTH_GOOGLE_SECRET` — from Google Cloud Console (OAuth 2.0 Client ID)
   * Authorized Redirect URI: `http://localhost:3000/api/auth/callback/google`

3. Push schema & seed default categories:
   ```bash
   npm run db:push
   npm run db:seed
   ```

4. Run dev server:
   ```bash
   npm run dev
   ```

## Deploy to Vercel + Neon (\$0/month Free Tier)

1. Create a free PostgreSQL database on [Neon](https://neon.tech) and copy the connection string.
2. Import this GitHub repository into [Vercel](https://vercel.com).
3. Add environment variables in Vercel Project Settings:
   * `DATABASE_URL`
   * `AUTH_SECRET`
   * `AUTH_GOOGLE_ID`
   * `AUTH_GOOGLE_SECRET`
4. Add your production Google OAuth Redirect URI in Google Cloud Console:
   * `https://<your-vercel-domain>/api/auth/callback/google`
5. Run `npm run db:push && npm run db:seed` against your production `DATABASE_URL` once.

## Verification Commands

```bash
npm run test       # Vitest unit tests (money math, FX snapshot, splits, analytics)
npm run typecheck  # TypeScript strict check
npm run lint       # ESLint check
npm run build      # Production Next.js build
```
