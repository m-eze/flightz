# NFlightz — Nigerian Flight Booking App

A modern one-stop flight reservation and booking platform for Nigerian domestic flights. Like Kayak, but built for Nigeria.

## Features

- **Flight Search** — Search flights between all 22 Nigerian airports by date and passengers
- **Compare & Filter** — Sort by price, duration, departure time; filter by airline
- **Instant Booking** — Book flights with passenger details, receive booking reference
- **Booking Dashboard** — View and search past bookings by reference number
- **Admin Panel** — System overview with airline fleet stats (admin role required)
- **Authentication** — NextAuth with credentials + Google OAuth
- **Paystack Payments** — Real payment integration (initialize, verify, webhook)
- **Email Notifications** — Booking confirmation via Resend (stubbed, ready to activate)
- **18 Nigerian Airlines** seeded with realistic route data (Air Peace, Arik Air, Ibom Air, Max Air, etc.)
- **22 Airports** covering all major Nigerian cities
- **462 Routes** covering all airport pairs with realistic distance-based pricing
- **44K+ Scheduled Flights** across 14 days on all routes

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS 4
- **Database:** PostgreSQL via Prisma ORM 7 (Neon serverless)
- **Auth:** NextAuth v5 (Credentials + Google OAuth)
- **Payments:** Paystack
- **Email:** Resend (stubbed)

## Getting Started

### Prerequisites
- Node.js 18+
- PostgreSQL database (free at [neon.tech](https://neon.tech))
- npm

### Install
```bash
npm install
```

### Setup environment
```bash
cp .env.example .env.local
# Edit .env.local with your credentials
```

### Setup database
```bash
npx prisma generate
npx prisma db push
npx prisma db seed
```

### Run dev server
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### Local dev database (Postgres.app)
`next dev` runs against a **local Postgres database** (`flightz` on `localhost:5433`, from Postgres.app) instead of the production Neon database — dev is fast and works offline. The override lives in `.env.development.local` (gitignored, and only loaded by `next dev`); production (`.env.local` / Vercel env) keeps Neon and is never affected.

One-time setup:
```bash
# 1) start Postgres.app (menu bar), then create the database:
/Applications/Postgres.app/Contents/Versions/13/bin/psql -h localhost -p 5433 -d postgres -U <you> -c "CREATE DATABASE flightz;"
# 2) apply the schema to it:
DATABASE_URL="postgresql://<you>@localhost:5433/flightz" npx prisma db push
```

Then start the dev server (`npm run dev`) and refresh the local data from live:
```bash
npm run sync:local              # copy current flight/airline/airport/route data from Neon
npm run sync:local -- --dry-run # preview before/after counts without writing
```
The sync is **read-only against Neon** (over the HTTP driver, since outbound TCP 5432 to Neon is blocked here) and writes only to the local database. It replaces `Airline`, `Airport`, `Route`, `Flight` and `FlightStats` with Neon's data and preserves your local user, bookings and deals, so local logins and test bookings survive a sync.

`npm run build` prerenders pages against the database, so for a local build keep Postgres.app running and point `DATABASE_URL` at the local database (the production build on Vercel uses Neon as usual).

### Real-time option: Neon tunnel
To develop against live data with no sync lag, `neon tunnel` (Neon CLI) forwards the production database to a local port — while it runs, point `DATABASE_URL` at that local endpoint. **Warning:** in that mode every write from your dev session hits the live database (bookings, admin edits), so treat it as read-only development; for anything that writes, use the local database above and sync it.

### Check your changes
```bash
npm test
npm run lint
```

The tests need no database or internet connection.

## Project Structure

```
nflightz/
├── prisma/
│   ├── schema.prisma    # Database schema (PostgreSQL)
│   └── seed.ts          # Nigerian flight data seeder
├── prisma.config.ts     # Prisma 7 datasource config
├── src/
│   ├── app/
│   │   ├── page.tsx              # Homepage with search form
│   │   ├── flights/
│   │   │   ├── page.tsx          # Search results + filters
│   │   │   └── [id]/book/        # Flight booking page
│   │   ├── dashboard/            # Booking history
│   │   ├── admin/                # Admin overview
│   │   ├── payment/              # Payment pages (callback)
│   │   ├── auth/                 # Login & register pages
│   │   └── api/
│   │       ├── flights/          # Flight search & detail APIs
│   │       ├── bookings/         # Booking CRUD APIs
│   │       ├── payment/          # Paystack (init, verify, webhook)
│   │       ├── auth/             # Auth endpoints (register)
│   │       └── admin/            # Admin stats APIs
│   ├── middleware.ts             # Route protection (/admin)
│   ├── lib/
│   │   ├── prisma.ts             # Prisma client singleton
│   │   ├── auth.ts               # NextAuth configuration
│   │   ├── email.ts              # Email stubs (Resend)
│   │   └── utils.ts              # Formatters (price, date, duration)
│   └── components/               # Reusable UI
│       └── Navbar.tsx
└── public/
```

## Airlines Included

Air Peace · Arik Air · Aero Contractors · Max Air · Azman Air · Ibom Air · Green Africa Airways · United Nigeria Airlines · Overland Airways · ValueJet · Rano Air · XEJet · NG Eagle · West Link Airlines · Pan African Airlines · Allied Air · K-Impex Airline · Dornier Aviation Nigeria

## Airports

LOS (Lagos) · ABV (Abuja) · KAN (Kano) · PHC (Port Harcourt) · ENU (Enugu) · QUO (Uyo) · CBQ (Calabar) · BNI (Benin) · QOW (Owerri) · ILR (Ilorin) · IBA (Ibadan) · JOS (Jos) · KAD (Kaduna) · AKR (Akure) · ABB (Asaba) · MDG (Maiduguri) · SKO (Sokoto) · YOL (Yola) · WAR (Warri) · GMO (Gombe) · BCU (Bauchi) · DKA (Katsina)

## Deployment

### Vercel + Neon (recommended)

1. Push to GitHub
2. Import repo in Vercel, set framework to Next.js
3. Create a Neon PostgreSQL database at [neon.tech](https://neon.tech)
4. Set environment variables in Vercel (see `.env.production.example`)
5. After deploy, run seed: `npx prisma db push --accept-data-loss && npx prisma db seed`

### Required env vars
| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon PostgreSQL connection string |
| `NEXTAUTH_SECRET` | Auth encryption (`openssl rand -base64 32`) |
| `NEXTAUTH_URL` | Your production URL |
| `PAYSTACK_SECRET_KEY` | Paystack secret key |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | Paystack public key |
| `NEXT_PUBLIC_APP_URL` | Same as NEXTAUTH_URL |

### Optional
| Variable | Purpose |
|---|---|
| `RESEND_API_KEY` | Email confirmations |
| `GOOGLE_CLIENT_ID` / `SECRET` | Social login |

Sign-up always creates ordinary accounts. On a new database, sign up first, then make that account the admin in the database: `update "User" set role = 'admin' where email = '<your email>'`. To change the admin's password later, run `node scripts/set-admin-password.mjs`.

## License

MIT