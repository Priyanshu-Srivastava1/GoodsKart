# GoodsKart

India-wide truck logistics marketplace that connects truck drivers with suppliers who need goods moved.

| App | Stack | Path |
| --- | --- | --- |
| Mobile (Android + iOS) | Expo SDK 58, React Native 0.88, Expo Router, TypeScript | `apps/mobile` |
| Admin web | Next.js 16 (App Router), Tailwind CSS 4, TypeScript | `apps/admin` |
| API | NestJS 12, TypeScript | `apps/api` |
| Shared types | Domain models, enums, INR/phone formatters | `packages/shared-types` |
| Validation | Zod schemas shared by apps and API (phone, OTP, GSTIN, vehicle no., DL) | `packages/validation` |
| API client | Typed fetch client used by mobile and admin | `packages/api-client` |
| Docs | Architecture, design system, API | `docs/` |

## Requirements

- **Node.js 22 LTS** (22.13+) recommended. The API and admin also run on Node 20.19+, but Expo SDK 58 / React Native 0.88 need 22.13+.
- npm 10+
- **PostgreSQL 16 + PostGIS 3**: run `docker compose up -d` (see `docker-compose.yml`) or use a native install. Windows steps for both are in [docs/setup-windows.md](docs/setup-windows.md).
- For devices: Expo Go (SDK 58) on your phone, or Android Studio / Xcode for simulators.

## First run

```bash
npm install                 # installs every workspace, builds the three packages, generates the Prisma client
cp apps/api/.env.example apps/api/.env
cp apps/admin/.env.example apps/admin/.env.local
cp apps/mobile/.env.example apps/mobile/.env

npm run db:up               # Postgres + PostGIS in Docker (skip if you installed Postgres natively)
npm run db:deploy           # apply migrations
npm run db:seed             # create the admin account from ADMIN_EMAIL / ADMIN_PASSWORD in apps/api/.env
```

Open three terminals (or VS Code: Terminal > Run Task > "GoodsKart: start all"):

```bash
npm run dev:api      # http://localhost:4000/api/v1    (OTP codes are printed in this terminal in dev)
npm run dev:web      # http://localhost:3000           WEBSITE for drivers and suppliers, mobile number + OTP only
npm run dev:admin    # http://localhost:3001/admin     admin console for staff (ADMIN_EMAIL / ADMIN_PASSWORD)
```

The website is the product for now; the phone app comes later from the same `apps/mobile` code
(`npm run dev:mobile` still starts Expo Go on 8081). Website details, GPS/https rules and going live: [docs/website.md](docs/website.md).

Still on Node 20? Expo SDK 58 needs `Promise.withResolvers` (Node 22). `npm run dev:web`, `npm run build:web` and `npm run dev:mobile` already load the small polyfill in `apps/mobile/scripts/node20-polyfill.cjs`, so they work on Node 20 too.

In development (`OTP_DEV_LOG=true`) the OTP screen also shows a blue "Test code" banner, so you can sign in on a phone without looking at the API terminal. It never appears when `OTP_DEV_LOG` is off.

Website on a phone: open `http://<your computer's LAN IP>:3000`; it finds the API on port 4000 of the same address. (Phone GPS sharing needs https; see docs/website.md.) Expo Go app on a phone: set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to your computer's LAN IP, for example `http://192.168.1.20:4000/api/v1`.

### Try the whole flow

The app opens with an **EN | हि** switch; every screen works in English and Hindi.

1. **Sign up (4 short steps):** mobile number → OTP (printed in the API terminal) → "I drive a truck" or "I send goods" plus your name → a short setup (driver: truck number, type, capacity, then licence number and home city; supplier: business name and what you usually send). Documents are added later from Profile.
2. **Driver Profile** shows "Profile N% complete" and a status chip for each document. Upload them there.
3. **Driver truck and licence:** Profile → My trucks → **Verify truck** (check with the government record if switched on, upload the RC, fix details) and Profile → Driving licence. With `VERIFICATION_PROVIDER=none` (the default) the app says the online check is off and the admin reviews the uploads.
   **Admin:** Verification → Pending trucks → open the RC → Approve or Reject with a reason. Drivers → open the driver → approve the documents → Verify. A truck is only approved with an RC upload or a matched record. See [docs/verification.md](docs/verification.md).
4. **Supplier:** Home → **Post Goods** (or the Post Goods tab): Where → What → When and which truck → Check and confirm. **Book a Truck** is the same 4 steps, then a list of nearby trucks to ask.
5. **Driver** (tabs Home, Find Loads, My Trips, Profile): go online, open the load from Home or Find Loads, **Accept** at the supplier's price or **Offer my price**.
6. **Supplier** (tabs Home, Post Goods, Bookings, Profile): Bookings shows the offer → **Accept and book**.
7. **Driver:** My Trips → Upcoming → **Goods loaded, start trip**. The phone shares its location then, every 5 minutes on the way, and on "Share my location".
8. **Supplier:** Home → Active shipments → **Track Shipment**: pickup, destination, truck position, ETA and Call Driver.
9. **Driver:** **Goods Delivered**. Earnings update on Home. Return loads near the trip's destination show on Home and in Find Loads.

Everything is stored in Postgres. Restart the API and you are still signed in.

### Sample data (dev only)

The database starts **empty**, so the screens show their real empty states. To review populated screens, run `npm run db:seed:demo`. Every sample record is tagged "(sample)", and the script refuses to run with `NODE_ENV=production`. Sign in on mobile as:

- `80000 00000`: sample supplier (has open loads with driver offers)
- `90000 00000`: sample verified driver in Mumbai with an approved LCV

If you already loaded sample data on Day 2, running `npm run db:seed:demo` again only adds the new marketplace samples (loads `GK-LS…`, driver locations and routes).

## Checks

```bash
npm run test:api                          # API end-to-end tests against your local Postgres
npm run typecheck                         # all workspaces
npm run build:api && npm run build:admin  # production builds
npm run export:web -w @goodskart/mobile   # Expo web bundle (catches bundling errors)
```

## What is real and what is next

**Real today**
- Phone OTP registration and login with hashed, rate-limited codes.
- 15-minute access tokens and rotating 30-day refresh tokens, with reuse detection and server-side logout.
- Role-based access control (supplier, driver, admin).
- Supplier and driver profiles, vehicles, addresses with PostGIS points, and KYC document upload.
- Admin review of documents and KYC, plus notifications.
- Truck (RC) and driving licence verification: consent, manual upload, admin queues (pending, approved, rejected, rejected documents, history with reasons), and a DigiLocker adapter that stays off until approved partner credentials are set. Nothing is approved automatically. Activation steps: [docs/verification.md](docs/verification.md).
- Simple Ola-style app in English and Hindi.
- Driver trip steps (Start Trip, Navigate to Pickup, Goods Loaded, Start Delivery, Complete Trip) with GPS sharing that stops when the trip ends.
- Live tracking over Socket.IO, only for that booking's supplier and driver: driver, truck, current location, last updated, ETA, Call Driver, status. Maps on the phone (react-native-maps).
- Road distance and traffic ETA from Google Routes when `GOOGLE_MAPS_SERVER_KEY` is set; otherwise a labelled estimate.
- Razorpay test-mode payments: server-created orders, checkout, signature check, webhook, transaction history, refunds and an admin Payments page. No escrow, no fake "paid" states. Keys and setup: [docs/maps-tracking-payments.md](docs/maps-tracking-payments.md).
- Load marketplace: suppliers post goods (with photos), search trucks and request one; drivers browse loads with filters and pagination, accept, quote, save, reject and contact the supplier; suppliers accept or decline offers; bookings run Accepted → In transit → Delivered with driver earnings.
- Duplicate listing prevention (the same supplier, route, date, goods and weight can only be open once, enforced in code and by a partial unique index).
- All of it persisted in PostgreSQL + PostGIS through Prisma migrations.
- No static or mock users: the only built-in account is the admin you create with `db:seed`.

**Next**, per `docs/architecture.md`:
- Live SMS OTP with Fast2SMS or MSG91 (the code is ready for both and needs a DLT template).
- Exact addresses (Places autocomplete). Pickup/drop still pick from a table of 67 Indian cities; freight estimates use assumed per-km rates (`packages/shared-types/src/freight.ts`).
- Background GPS in your own development build (Expo Go can only share while the app is open).
- Redis adapter for Socket.IO when there is more than one API server.
- FCM push.
- Razorpay live mode and driver payouts.
- Mappls as a second maps provider.
