# Architecture

```
goodskart/
├─ apps/
│  ├─ mobile/   Expo Router app (Android, iOS, web preview)
│  ├─ admin/    Next.js admin console
│  └─ api/      NestJS REST API (+ Prisma schema)
├─ packages/
│  ├─ shared-types/  domain types, enums, formatters (built to dist, CJS)
│  ├─ validation/    Zod schemas used on client AND server
│  └─ api-client/    typed HTTP client; the only way screens talk to the API
└─ docs/
```

npm workspaces; `npm install` runs `build:packages` so apps consume compiled `dist/`. Run `npm run dev -w @goodskart/<pkg>` to watch a package while changing it.

## Data flow

The request path is:

Screen → `useApi()` hook → `api.*` (packages/api-client) → NestJS controller → `ZodPipe` (packages/validation) → service → Prisma → PostgreSQL + PostGIS.

Errors always come back as `{ statusCode, message, code }` (see `HttpErrorFilter`, which also maps Prisma P2002 to 409 and P2025 to 404) and surface in the UI as `ApiError.message`.

## Auth

**Mobile: phone + password.**
- `/auth/password/sign-up` makes the account and `/auth/password/sign-in` opens it. Passwords are scrypt hashes in `User.passwordHash`.
- Sign-up sends no SMS, so `phoneVerified` stays false. The first time someone signs in to such an account with an SMS code, the old password and its sessions stop working: that person proved the number, the one who signed up did not.
- Wrong passwords: 5 per number and address, 50 per number, every 15 minutes. Sign-ups: 30 per address an hour.
- Changing the password signs out every other device.

**Website: Google.**
- `/auth/google` finds the account by Google's id (`User.googleId`), never by email. A first sign-in makes an account with no phone; choosing a role needs one.
- `/me/google` connects Google to an existing account. Staff accounts are refused in both places.
- Like a password, the Google link of a number that was never proven ends when someone proves the number with an SMS code.

**Mobile: phone + 6-digit OTP.** The other way in, and the way back in after a forgotten password (`newPassword` in the same request).
- Firebase sends and verifies the code. The app exchanges its ID token at `/auth/firebase/phone`. The API verifies the project, phone provider and Indian number before issuing a GoodsKart session.
- With `STARTMESSAGING_API_KEY` set, the API sends and checks the code itself (`/auth/otp/request`, `/auth/otp/verify`; [guide](sms-login.md)). Only an HMAC of the code is stored; it lives 5 minutes, works once and allows 5 guesses. Requests are limited per number, per visitor and per day, because each SMS costs money.
- Without that key, those endpoints work only for the test suite or with `LOCAL_OTP_TOOLS=true` in development, with a console, Fast2SMS or MSG91 sender.

**Mobile: WhatsApp message.** Replaces the SMS code while `PHONE_LOGIN` is `whatsapp` and the three `WHATSAPP_` values are set ([guide](whatsapp-login.md)).
- We send nothing. The page shows a code, the person sends it to our WhatsApp number, and Meta's signed webhook tells us which number it came from.
- A sign-in needs the message from the typed number and a secret that only the asking browser holds. `WhatsappLogin` stores hashes of both; a code lives 10 minutes and works once.
- What it can't stop: someone who talks a person into sending the message for them, as with reading out an SMS code. The message itself warns about this.

**Tokens.**
- The access JWT lasts 15 min.
- The refresh token lasts 30 days and rotates on every use. Only its hash is stored, and reuse revokes the token family.
- Mobile keeps the pair in Keychain/Keystore (expo-secure-store; localStorage on web).
- The admin site keeps it in localStorage.
- Both clients refresh once on a 401 (single-flight in `HttpClient`) and then sign out. Logout revokes the refresh token on the server.

**Roles.**
- `UserRole` rows hold the roles.
- A global `AccessGuard` checks the JWT on every route except `@Public()` ones and enforces `@Roles(...)`.
- An account is either SUPPLIER or DRIVER (picking the other one returns 409). ADMIN is separate.

**Onboarding.**
- `needsOnboarding` is true until the user has a role and a profile for it.
- The route groups `(auth)`, `(onboarding)`, `(app)` and `(account)` guard navigation.

**Admin.**
- An ADMIN user in the database with a scrypt-hashed password, created by `npm run db:seed` from `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
- `@Roles('ADMIN')` on `/admin/*`.
- Next: 2FA and moving the token to an httpOnly cookie.

## Persistence

PostgreSQL 16 + PostGIS 3.4 through Prisma 7, using the `prisma-client` generator and the `@prisma/adapter-pg` driver adapter. The schema is `apps/api/prisma/schema.prisma`; the migrations are in `apps/api/prisma/migrations/`.

Models:
- **Accounts:** `User`, `UserRole`, `OtpChallenge`, `RefreshToken`
- **Profiles and KYC:** `SupplierProfile`, `DriverProfile`, `Vehicle`, `Address`, `Document`
- **Marketplace:** `Load`, `LoadPhoto`, `LoadQuote`, `LoadInvite`, `SavedLoad`, `LoadDismissal`, `PreferredRoute`, `Booking`, `Payment`, `Notification`

API modules for the marketplace: `LoadModule` (supplier loads, driver marketplace, quotes, invites, bookings), `VehicleSearchModule` (truck search with PostGIS distance, availability rank and freight estimate) and `AvailabilityModule` (driver location, free-from date, own rate, preferred routes, earnings).

Marketplace rules:
- A load is OPEN → BOOKED, CANCELLED or EXPIRED (past pickup date, expired on read).
- Booking uses an optimistic lock (`OPEN → BOOKED` must update exactly one row), so two accepts can't both win.
- One offer per driver per load; at most one accepted offer per load (partial unique index).
- Duplicate listings: `dedupeKey` (supplier + route + date + goods + weight) is unique among OPEN loads (partial unique index).
- Accepting, quoting and contacting need a KYC-verified driver with an approved truck that fits the load.

Points are `geography(Point,4326)` with GIST indexes (`DriverProfile.lastLocation`, `Address.location`, `Booking.pickupPoint`, `Load.pickupPoint`; load points are filled by a trigger), read and written with raw SQL (`ST_MakePoint`, `ST_DWithin`).

Rules enforced in the database:
- One default address per user.
- One primary vehicle per driver.
- Unique phone, email, GSTIN, licence and registration number.

Uploaded KYC files are stored on local disk under `UPLOAD_DIR`, or in the `StoredFile` table with `UPLOAD_STORE=database` (used on Render, whose free disk is wiped on every restart; capped by `UPLOAD_DB_MAX_MB`):
- The server chooses each storage key.
- The file type is checked by magic bytes.
- Files are served only to their owner or an admin.

Truck and goods photos use the same storage but are served through short-lived HMAC-signed `/media/...` URLs, because `<Image>` on the web can't send an auth header.

Swap `StorageService` for S3 or GCS when uploads outgrow the database cap.

Admin sign-in allows 5 wrong passwords per address and 50 per account every 15 minutes (`AttemptLimiter`, in memory, so move it to Redis if the API ever runs as more than one process).

Assumptions until Maps is wired in: cities come from a 67-city table (`packages/shared-types/src/cities.ts`), road distance is straight-line × 1.3, and freight estimates use assumed per-km rates and minimum fares per truck type (`packages/shared-types/src/freight.ts`). Drivers can set their own rate.

There is no mock data. `npm run db:seed:demo` adds rows tagged "(sample)" on a developer machine only.

## Roadmap mapping for the rest of the stack

| Concern | Plan |
| --- | --- |
| Socket.IO + Redis | **Built (Day 5B)**: `/tracking` gateway for live location and trip steps, single process. Next: Redis adapter for multi-instance fan-out, Redis also for OTP rate limits |
| Firebase Cloud Messaging | `fcmTokens` on User; notify on booking/KYC/payment events alongside in-app notifications |
| Razorpay | **Built (Day 5B), test mode**: orders, hosted checkout, signature check, webhook, refunds, admin page. Next: driver payouts (Route/RazorpayX), invoices |
| Google Maps / Mappls | **Built (Day 5B)**: Google Routes API road distance + traffic ETA behind `MAPS_PROVIDER`, estimate fallback; react-native-maps on the phone. Next: Places autocomplete for exact addresses, Mappls provider |

## Mobile UI (redesign)

- Four tabs per role, chosen in `components/domain/TabBar.tsx`. Driver: Home, Find Loads, My Trips, Profile. Supplier: Home, Post Goods, Bookings, Profile. Tab routes redirect when opened by the other role.
- Language: `src/i18n` holds every string as an `[English, Hindi]` pair (`strings.ts`), typed so a missing key fails `tsc`. The choice is saved on the device; Hindi text uses Noto Sans Devanagari.
- Simple building blocks live in `components/ui/Simple.tsx` (StepBar, Segmented, StatusPill, BigTile, ChoiceRow, KeyValue, RouteStack).
- Tracking (Day 5B, details in `docs/maps-tracking-payments.md`): `TrackingService` (apps/api/src/modules/tracking) owns trip stages, GPS fixes and `TrackInfo`; `TrackingGateway` pushes it to the booking's room. `MapsService` (modules/maps) answers routes from Google or the estimate. On the phone, `src/lib/trip-location.ts` shares GPS during a live trip (background task only outside Expo Go), `src/lib/live.ts` holds the shared socket and `useLiveTrack` (60 s polling when the socket is down). Map component: `components/map/GKMap` (react-native-maps; `.web.tsx` sketch in the browser).
- Payments (Day 5B): `PaymentsService` (modules/payments) with `RazorpayClient` (plain HTTPS + Basic auth, no SDK), hosted checkout page, webhook with raw body (`rawBody: true` in main.ts). Tables `Payment`, `Refund`, `PaymentEvent`. Status only moves forward.
- Return loads are the normal load search with `pickupCity` = the active trip's drop city and `fitsMyTrucks`.
