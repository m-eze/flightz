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