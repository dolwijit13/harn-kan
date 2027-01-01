# หารกัน (Harn Kan)

The name is Thai for _split it together_. หารกัน is a web app for splitting expenses with a partner or a group of friends. It works on a phone, installs to the home screen, and has a Thai and an English interface.

## Features

- **Groups.** Create a group for two people or more, and invite others with a link. Members sign in with Google.
- **Expenses.** Split a bill equally, by exact amount, percentage, or shares, or have one person owe all of it. An itemized bill splits each item, and adds the service charge and VAT.
- **Categories.** The app picks a category from the description, and learns from the past expenses of the group. You can pick another one.
- **Currencies.** An expense in another currency converts to the group's currency at the rate for that date. You can also enter the rate yourself. The group's currency can't change after the group has expenses, transfers, or recurring bills.
- **Balances.** The home page shows what you owe or get back, and a short list of transfers that settles the group.
- **Transfers.** A transfer counts from the moment someone records it. The receiver can reject it, and the person who recorded it can undo it.
- **Recurring bills.** Weekly, biweekly, monthly, and yearly bills become expenses on their due date.
- **Monthly summary.** See the total, your share, the change from the month before, the categories, and a chart of 6 or 12 months.
- **Notifications.** Members can get a push notification when someone adds, edits, or deletes an expense, or records or undoes a transfer.
- **More.** Receipt photos, comments, an activity history, search, CSV export, and light and dark themes.

## Tech stack

Next.js 15 with the App Router, TypeScript, Tailwind CSS, Neon PostgreSQL, Drizzle, Auth.js v5, and TanStack Query. Exchange rates come from [Frankfurter](https://frankfurter.dev).

## Get started

1. Install the dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local`, and set these variables:

   | Variable | Required | Purpose |
   |---|---|---|
   | `DATABASE_URL` | Yes | Neon PostgreSQL connection string |
   | `AUTH_SECRET` | Yes | Key that encrypts the sessions |
   | `AUTH_URL` | Yes | URL of the app |
   | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Yes | Google OAuth 2.0 client |
   | `CRON_SECRET` | For recurring bills | Key for the daily job that adds due bills |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | For notifications | Web Push keys |
   | `VAPID_SUBJECT` | No | Contact address that the push services see |

   `.env.example` has the commands that generate the keys and the redirect URI for Google. Use a test database for development, because the local app writes to the database in `DATABASE_URL`.

3. Create the tables and the default categories in a new database:

   ```bash
   npm run db:push
   npm run db:seed
   ```

4. Start the development server:

   ```bash
   npm run dev
   ```

## Update an existing database

When a new version changes the tables, run the migration before you deploy that version:

```bash
npm run db:migrate
```

The script reads `DATABASE_URL` from the environment or from `.env.local`, and doesn't read `.env`. It's safe to run more than once.

## Deploy

The app runs on Vercel. `vercel.json` schedules the recurring bills job every day at 01:00 UTC, which is 08:00 in Thailand. The job returns an error when `CRON_SECRET` isn't set.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm run build` | Creates a production build |
| `npm run test` | Runs the unit tests, and the API tests on an in-memory database |
| `npm run typecheck` | Checks the types |
| `npm run lint` | Runs ESLint |
| `npm run db:push` | Creates the tables in a new database |
| `npm run db:seed` | Adds the default categories |
| `npm run db:migrate` | Updates an existing database and adds the default categories |
