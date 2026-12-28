# API (v1)

Base URL: `http://localhost:4000/api/v1`. JSON in, JSON out.

- Money is integer **paise**.
- Phone numbers are 10-digit Indian mobiles. The API also accepts `+91`, spaces and a leading 0.
- Errors look like `{ statusCode, message, code? }`. A duplicate unique value, such as a vehicle number, licence or GSTIN, returns **409** with a field-specific message.

## Auth model

- **Access token:** a JWT (HS256) valid for **15 minutes**, sent as `Authorization: Bearer <token>`. Its claims are `{ sub, roles, sid }`.
- **Refresh token:** an opaque random string valid for **30 days**.
  - Only its SHA-256 hash is stored, in `RefreshToken`.
  - Each `/auth/refresh` call returns a **new pair** and revokes the old refresh token.
  - Presenting a revoked token again is treated as theft, and the server revokes the **whole session family**.
- **Phone sign-in:** Firebase verifies the SMS code. The API verifies the Firebase ID token and uses its signed phone number to create or resume a GoodsKart account.
- **Roles:** `SUPPLIER`, `DRIVER`, `ADMIN`.
  - Every route needs a valid access token unless it is marked public.
  - Role-restricted routes return **403** to other roles.
  - `POST /me/role` re-issues tokens, so the new role is inside the JWT.

| Status | Meaning |
| --- | --- |
| 400 | Validation error, wrong/expired/used OTP |
| 401 | Missing/expired access token, invalid refresh token. The clients refresh once, then sign out. |
| 403 | Wrong role, suspended account, driver going online before KYC is verified |
| 404 | Not found, or not yours |
| 409 | Duplicate value, deleting an approved document, picking a second app role |
| 429 | OTP resend cooldown or hourly limit, or too many wrong passwords |

## Endpoints

"user" means any signed-in account.

| Method | Path | Auth | Body / query | Returns |
| --- | --- | --- | --- | --- |
| GET | `/health` | public | | `{ status, database, uptimeSeconds }` |
| GET | `/health/live` | public | | `{ status }`, no database query (for hosting health checks) |
| POST | `/auth/password/sign-up` | public | `{ name, phone, password }` | `AuthSession`; 409 `PHONE_TAKEN` |
| POST | `/auth/password/sign-in` | public | `{ phone, password }` | `AuthSession`; 401 `BAD_CREDENTIALS` |
| POST | `/auth/google` | public | `{ idToken }` (Firebase, Google provider) | `AuthSession`; makes the account the first time, without a phone |
| POST | `/auth/firebase/phone` | public | `{ idToken, newPassword? }` (`newPassword` resets the password) | `AuthSession` (tokens + user + needsOnboarding) |
| GET | `/auth/phone-login` | public | | `{ method }`: `whatsapp`, `otp` (this API sends the SMS code) or `sms` (Firebase does) |
| POST | `/auth/otp/request` | public | `{ phone }` | `OtpRequestResponse`; 429 `OTP_COOLDOWN`, `OTP_RATE_LIMIT`, `OTP_DAILY_LIMIT`; 503 `OTP_SEND_FAILED`; 404 unless the method is `otp` |
| POST | `/auth/otp/verify` | public | `{ phone, code, newPassword? }` | `AuthSession`; 400 `OTP_INVALID`, `OTP_EXPIRED`, `OTP_LOCKED`, `OTP_USED`; 404 unless the method is `otp` |
| POST | `/auth/whatsapp/start` | public | `{ phone }` | `WhatsappLoginStart`: the code to send, our number, and a secret for this browser; 503 `WHATSAPP_OFF` |
| POST | `/auth/whatsapp/finish` | public | `{ secret, newPassword? }` | `WhatsappLoginResult`: `waiting`, `wrong_number`, `hidden_number`, or `done` with the `AuthSession`; 400 `WHATSAPP_EXPIRED` |
| GET / POST | `/auth/whatsapp/webhook` | Meta only | POST signed with the app secret | |
| POST | `/auth/admin/login` | public | `{ email, password }` | `AuthSession` |
| POST | `/auth/admin/google` | public | `{ idToken }` (Firebase, Google provider) | `AuthSession` for the admin account; 403 unless the Google email is `ADMIN_GOOGLE_EMAIL` |
| POST | `/auth/refresh` | public | `{ refreshToken }` | `TokenPair` (rotated) |
| POST | `/auth/logout` | public | `{ refreshToken }` | 204 |
| POST | `/auth/logout-all` | user | | 204 (revokes every session) |
| GET / PATCH | `/me` | user | PATCH `{ name?, email?, phone? }` (`phone` only while the account has none; 409 `PHONE_TAKEN`) | `Me` (user + supplierProfile + driverProfile) |
| POST | `/me/password` | user | `{ currentPassword?, newPassword }` | 204; signs out other devices |
| POST | `/me/google` | user | `{ idToken }` | `Me`; connects the Google account; 409 `GOOGLE_TAKEN` |
| POST | `/me/role` | user | `{ role: SUPPLIER \| DRIVER }` | `AuthSession` (new tokens) |
| GET / PUT | `/me/supplier-profile` | supplier | `{ businessName, gstin?, goodsCategory }` | `SupplierProfile` |
| GET / PUT | `/me/driver-profile` | driver | `{ licenseNumber, licenseExpiry?, baseCity, baseState }` | `DriverProfile` |
| GET / POST | `/me/vehicles` | driver | `{ registrationNumber, truckType, capacityTonnes, make?, model?, manufactureYear?, isPrimary? }` | `Vehicle[]` / `Vehicle` |
| PATCH / DELETE | `/me/vehicles/:id` | driver | partial body | `Vehicle` / 204 |
| GET / POST | `/me/addresses` | user | `{ label, line1, line2?, landmark?, city, state, pincode, lat?, lng?, isDefault? }` | `Address[]` / `Address` |
| PATCH / DELETE | `/me/addresses/:id` | user | partial body | `Address` / 204 |
| GET | `/me/documents` | user | | `DocumentRecord[]` |
| POST | `/me/documents` | user | multipart: `file` (JPG/PNG/WebP/PDF, at most 8 MB), `type`, `number?`, `vehicleId?` (required for `VEHICLE_RC`: 400 `RC_NEEDS_VEHICLE`) | `DocumentRecord` |
| DELETE | `/me/documents/:id` | user | | 204 (409 once approved) |
| GET | `/documents/:id/file` | owner or admin | | the file bytes |
| GET | `/me/supplier/home` | supplier | | `SupplierHomeSummary` |
| GET | `/me/driver/home` | driver | | `DriverHomeSummary` (earnings, active trips, requests, trucks, routes, and up to 10 open loads your trucks fit within 150 km or on your routes) |
| PATCH | `/me/driver/status` | driver | `{ isOnline }` | `{ isOnline }` (403 until KYC verified) |
| PUT | `/me/vehicles/:id/photo` | driver | multipart `file` (JPG/PNG/WebP) | `Vehicle` with `photoUrl` |
| GET / PUT | `/me/availability` | driver | `{ currentCity?, currentState?, availableFrom?, ratePerKm? (₹) }`, or `{ lat, lng }` from the phone's GPS (current city becomes the nearest known city) | `DriverAvailability` |
| GET / POST | `/me/routes` | driver | `{ fromCity, fromState, toCity, toState }` (max 10) | `PreferredRoute[]` |
| DELETE | `/me/routes/:id` | driver | | 204 |
| GET | `/me/driver/earnings` | driver | | `DriverEarnings` (today, week, month in IST, total) |
| GET | `/me/bookings` | supplier or driver | `page, pageSize, status, scope=active\|past\|all, trip=started\|notStarted` | `Paginated<Booking>` |
| PATCH | `/bookings/:id/status` | party to the booking | `{ status: IN_TRANSIT \| DELIVERED \| CANCELLED, confirmAway? }` | `Booking` (driver starts and delivers; either side cancels before pickup; a driver cancel reopens the load) |
| POST | `/loads` | supplier | `postLoadSchema` (flat: pickup*/drop* address, city, state, pincode?; pickupDate; goodsCategory; weightTonnes; lengthFt/widthFt/heightFt?; truckType?; minCapacityTonnes?; instructions; offerRupees) | `Load` (409 `DUPLICATE_LOAD`, 400 `UNKNOWN_CITY`) |
| GET | `/loads/mine` | supplier | `page, pageSize, status` | `Paginated<Load>` |
| GET | `/loads/mine/:id` | supplier | | `SupplierLoadDetail` (quotes, invites, booking) |
| POST / DELETE | `/loads/:id/photos`, `/loads/:id/photos/:photoId` | supplier | multipart `file` (max 6 photos) | `Load` / 204 |
| POST | `/loads/:id/cancel` | supplier | | `Load` |
| POST | `/loads/:id/quotes/:quoteId/accept` / `decline` | supplier | | `SupplierLoadDetail` (accept books the load; other offers are declined) |
| POST | `/loads/:id/invites` | supplier | `{ vehicleId }` | `SupplierLoadDetail` (request a specific truck) |
| GET | `/loads` | driver | `page, pageSize, pickupCity/State, dropCity/State, truckType, maxWeight, minOfferRupees, pickupFrom, pickupTo, radiusKm, fitsMyTrucks, sort=newest\|nearest\|pickup\|offer` | `Paginated<LoadForDriver> & { location }` |
| GET | `/loads/saved`, `/loads/quoted`, `/loads/requests` | driver | | saved loads, loads I quoted, supplier requests |
| GET | `/loads/:id` | driver | | `LoadForDriver` |
| POST | `/loads/:id/accept` | verified driver | `{ vehicleId? }` | `LoadForDriver` (books at once if the supplier requested this truck) |
| POST / DELETE | `/loads/:id/quote` | verified driver | `{ amountRupees, vehicleId?, message? }` | `LoadForDriver` (one offer per driver per load; posting again revises it) |
| POST / DELETE | `/loads/:id/reject` | driver | | 204 (hides the load; DELETE undoes) |
| PUT / DELETE | `/loads/:id/save` | driver | | `{ saved }` |
| GET | `/loads/:id/contact` | verified driver | | `{ name, businessName, phone }` |
| GET | `/trucks/search` | supplier | `city, state, dropCity?, dropState?, truckType, minCapacity, availability=available\|any, maxRatePerKm, maxFreight, radiusKm (default 200), page, pageSize` | `Paginated<TruckSearchResult> & { tripKm }` |
| GET | `/bookings/:id/track` | supplier or driver of that booking (others get 404) | | `TrackInfo`: stage, pickup, drop, truck (last GPS point, nearest city within 30 km, heading, speed, accuracy, updatedAt; only while the trip is live), km left and ETA (`etaSource` google or estimate), main route (distance, duration, polyline), driver and supplier name/phone, `tracking { live, startedAt, endedAt }`, timeline |
| POST | `/bookings/:id/trip` | driver of that booking | `{ action: START \| LOADED \| START_DELIVERY \| COMPLETE, confirmAway? }` | `TrackInfo` (409 `BAD_TRIP_STEP` out of order, 409 `OTHER_TRIP_ACTIVE` if another trip is live). `LOADED` and `COMPLETE` answer 409 `TRUCK_FAR` (`details.km`) when the truck is more than 3 km from the stop (30 km when the load has only a city), or 409 `LOCATION_UNKNOWN` when it was not seen there and has sent no position in the last 15 minutes. Send `confirmAway: true` to go on; the supplier's alert then says where the truck was |
| POST | `/bookings/:id/location` | driver of that booking | `{ lat, lng, accuracyM?, heading?, speedKmph?, at? }` | `{ ok, stored, broadcast }` (409 `TRACKING_OFF` when the trip is not live; older fixes are ignored) |
| GET | `/maps/config` | user | | `MapsConfig` (`provider google\|none`) |
| GET | `/payments/config` | user | | `PaymentsConfig` (`enabled`, `mode test\|live`, `webhook`) |
| GET | `/bookings/:id/fare` | supplier or driver of that booking | | `FarePayment` (`NOT_DUE \| DUE \| CUSTOMER_PAID \| RECEIVED \| PAID_ONLINE \| NOT_PAYABLE`); the supplier gets the driver's UPI ID only while the fare is due |
| POST | `/bookings/:id/fare/method` | supplier of that booking | `{ method: UPI \| CASH }` | `FarePayment` (409 `NO_DRIVER_UPI`, `ALREADY_PAID`, `NOT_PAYABLE`) |
| POST | `/bookings/:id/fare/paid` | supplier of that booking | | `FarePayment`; asks the driver to check, does not mark it paid |
| POST | `/bookings/:id/fare/received` | driver of that booking | `{ method: UPI \| CASH }` | `FarePayment`; final |
| GET, PUT | `/me/driver/upi` | driver | `{ upiId }` (empty removes it) | `DriverUpi` |
| GET | `/bookings/:id/payment` | supplier of that booking | | `BookingPaymentState` (`NOT_CONFIGURED \| UNPAID \| PENDING \| PAID \| PARTIALLY_REFUNDED \| REFUNDED \| NOT_PAYABLE`) |
| POST | `/bookings/:id/payment/checkout` | supplier of that booking | `{ returnUrl? }` (goodskart:// or exp:// only) | `CheckoutStart` (`orderId`, `amount` paise, `checkoutUrl`); 409 `ALREADY_PAID`, `NOT_PAYABLE`; 503 when Razorpay keys are missing |
| POST | `/payments/verify` | supplier | `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }` | `PaymentRecord` (400 `BAD_SIGNATURE`) |
| GET | `/me/payments` | supplier | `page, pageSize` | `Paginated<PaymentRecord>` with refunds |
| GET | `/payments/checkout?t=` | public, 30-minute checkout token | | hosted HTML page that opens Razorpay Checkout (no-store, no framing) |
| POST | `/payments/checkout/verify?t=` | public, checkout token | Razorpay handler response | `{ ok, status }` |
| POST | `/payments/webhook` | public, `X-Razorpay-Signature` (HMAC of raw body) | Razorpay event | `{ ok, outcome }` (400 bad signature, 503 no webhook secret; repeated `X-Razorpay-Event-Id` ignored) |
| GET | `/admin/payments` | admin | `page, pageSize, search, status` | `Paginated<PaymentRecord> & { refundsNeeded }` |
| GET | `/admin/payments/events` | admin | `page, pageSize` | `Paginated<AdminPaymentEventRow>` (webhook log) |
| POST | `/admin/payments/:id/refunds` | admin | `{ amount? (₹, default all that is left), reason }` | `PaymentRecord` (400 `REFUND_TOO_LARGE`, 409 `NOT_REFUNDABLE`) |
| POST | `/admin/payments/:id/sync` | admin | | `PaymentRecord` (re-reads the order's payments from Razorpay) |
| GET | `/media/:key?e=&s=` | public, signed | | truck and goods photos (HMAC-signed URLs that expire) |
| GET | `/admin/loads` | admin | `page, pageSize, search, status` | `Paginated<Load>` |
| GET | `/notifications` | user | | `AppNotification[]` |
| POST | `/notifications/read-all` | user | | 204 |
| GET | `/admin/overview` | admin | | `AdminOverviewStats` (includes `pendingKyc`, `pendingDocuments`, `pendingVehicles`, `openLoads`, `pendingOffers`; the KYC and vehicle counts leave out people and trucks with nothing uploaded to check) |
| GET | `/admin/bookings` | admin | `page, pageSize, search, status` | `Paginated<Booking>` |
| GET | `/admin/drivers` | admin | `page, pageSize, search, kycStatus` | `Paginated<DriverProfile>` |
| GET | `/admin/suppliers` | admin | `page, pageSize, search, kycStatus` | `Paginated<SupplierProfile>` |
| GET | `/admin/users/:id` | admin | | `AdminUserDetail` (profile, vehicles, addresses, documents) |
| PATCH | `/admin/users/:id/kyc` | admin | `{ status: VERIFIED \| REJECTED, note? }` | `AdminUserDetail` (VERIFIED needs a non-rejected licence upload or a MATCHED DigiLocker licence for a driver, else 400 `NO_LICENCE_EVIDENCE`; it also approves the licence files, and pending trucks that have a non-rejected RC upload or a MATCHED DigiLocker record, with their RC files; the user is notified) |
| PATCH | `/admin/documents/:id` | admin | `{ status: APPROVED \| REJECTED, note? }` (note of 3+ characters required when rejecting) | `DocumentRecord` |
| GET | `/verification/config` | user | | `VerificationConfig` (`configured`, `provider`, `mode`, `consentVersion`) |
| POST | `/me/vehicles/:id/verify` | driver | `{ consent: true, consentVersion, lang }` | `VerificationStartResult` (`UNAVAILABLE` when no provider is configured, `REDIRECT` + `redirectUrl` + `sessionId` for DigiLocker). Max 10 a day per user |
| GET / PATCH | `/me/licence` | driver | PATCH `{ licenseNumber, licenseExpiry? }` | `DriverLicenceStatus` |
| POST | `/me/licence/verify` | driver | same as vehicle verify | `VerificationStartResult` |
| GET | `/verification/sessions/:id` | owner | | `VerificationSessionStatus` (polled by the app after DigiLocker) |
| GET | `/verification/digilocker/callback` | public (OAuth `state` + PKCE) | `code, state` or `error` | redirect to `DIGILOCKER_APP_RETURN_URL?session=` or a small "go back to the app" page |
| GET | `/admin/verification/vehicles` | admin | `status=PENDING\|APPROVED\|REJECTED, evidence=ready\|missing, search, page, pageSize` | `Paginated<AdminVehicleReviewRow>` |
| PATCH | `/admin/vehicles/:id` | admin | `{ status: APPROVED \| REJECTED, note? }` | `AdminVehicleReviewRow` (approve needs an RC upload that is not rejected, or a MATCHED DigiLocker record: 400 `NO_RC_EVIDENCE`) |
| POST | `/admin/vehicles/approve` | admin | `{ ids: string[] }` (1 to 50) | `BulkApproveResult` (`approved`, `skipped` with the reason) |
| POST | `/admin/vehicles/:id/record-check` | admin | `{ registrationNumber, result: MATCHED \| NOT_FOUND \| MISMATCH, registrationStatus?, insuranceValidUpto?, fitnessValidUpto?, note? }` | `Vehicle` (what the admin saw on the Parivahan website; 409 `NUMBER_CHANGED` / `ALREADY_MATCHED`) |
| POST | `/admin/users/:id/licence-check` | admin | `{ licenceNumber, result, status?, validUpto?, transportValidUpto?, note? }` | `DriverLicenceStatus` |
| GET | `/admin/verification/documents` | admin | `status (default REJECTED), type?, search, page, pageSize` | `Paginated<AdminDocumentReviewRow>` |
| GET | `/admin/verification/history` | admin | `kind?, userId?, page, pageSize` | `Paginated<AdminVerificationLogRow>` |

## Live tracking socket

Socket.IO namespace `/tracking` (same host and port as the API, without `/api/v1`). Connect with `auth: { token: <access token> }`;
a missing or expired token fails the connection with `connect_error` message `TOKEN_EXPIRED` (refresh and reconnect).

| Direction | Event | Payload | Notes |
| --- | --- | --- | --- |
| client → server | `track:join` | `{ bookingId }` | ack `{ ok, track }`; only the booking's supplier or driver; joins the room until the trip ends |
| client → server | `track:leave` | `{ bookingId }` | ack `{ ok }` |
| driver → server | `driver:location` | same as `POST /bookings/:id/location` | ack `{ ok, stored, broadcast }` or `{ ok: false, code }` |
| server → client | `track:update` | `TrackInfo` | on every trip step and on fixes at most every `TRACKING_MIN_INTERVAL_SECONDS` |
| server → client | `track:ended` | `TrackInfo` | trip completed or cancelled; the room is closed |

Types live in `packages/shared-types/src/models.ts`; request schemas live in `packages/validation/src/index.ts`. The end-to-end tests in `apps/api/test/` exercise every row above against a real Postgres database.

Money is integer paise in every response. Request bodies take whole rupees where the field name says so (`offerRupees`, `amountRupees`, `ratePerKm`).
