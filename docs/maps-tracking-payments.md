# Maps, GPS, live tracking and payments (Day 5B)

> **Quick key setup:** see [google-maps-razorpay-keys.md](google-maps-razorpay-keys.md) (Google Cloud project,
> the 4 APIs, server + browser key restrictions, Razorpay test keys). The website map module is in
> `apps/mobile/src/components/map/` (Google Maps JS with OpenStreetMap fallback).

Everything in this milestone works with **no keys at all**: maps fall back to a clearly labelled
estimate and online payment shows "Online payment is not switched on yet". Add keys one at a time
as below. Every key lives in `apps/api/.env` on the server. None of them go in the app.

## 1. What you need to get

| What | Where to get it | Env line (apps/api/.env) | Needed for |
|---|---|---|---|
| Google **Routes API** server key | Google Cloud Console → create/choose a project → enable billing → APIs & Services → Library → enable **Routes API** → Credentials → Create credentials → API key → restrict it to *Routes API* (and to your server's IP once you deploy) | `MAPS_PROVIDER=google`, `GOOGLE_MAPS_SERVER_KEY=...` | Road distance on new loads, route line, traffic ETA on Track Shipment |
| Razorpay **test** Key Id + Key Secret | Razorpay Dashboard → switch to **Test Mode** (top bar) → Account & Settings → API Keys → Generate Test Key. The secret is shown once: save it. | `RAZORPAY_KEY_ID=rzp_test_...`, `RAZORPAY_KEY_SECRET=...` | Pay button, checkout, signature check |
| Razorpay **webhook** secret | Dashboard (Test Mode) → Account & Settings → Webhooks → Add New Webhook. URL `https://<your public API>/api/v1/payments/webhook`. Pick a secret yourself. Events: `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, `refund.failed` | `RAZORPAY_WEBHOOK_SECRET=...` | Payment and refund status even when the phone closes the checkout early |
| Public API address | Your laptop's LAN address for testing on the phone (for example `http://192.168.1.58:4000/api/v1`), or your https domain later | `PUBLIC_API_URL=...` | The checkout page link that opens on the phone |
| (Optional, dev build only) Maps SDK keys | Google Cloud → enable **Maps SDK for Android** / **Maps SDK for iOS** → separate keys restricted to package/bundle `in.goodskart.app` | `apps/mobile/.env`: `GOOGLE_MAPS_ANDROID_KEY`, `GOOGLE_MAPS_IOS_KEY` | Your own app build only. Expo Go does not need them. |

Notes:
- **Webhooks need a public https URL.** Razorpay cannot reach `localhost` or `192.168.x.x`. While testing on the laptop,
  payments still work without the webhook (the app's checkout result is signature-checked and read back from Razorpay,
  and admin can press *Re-check with Razorpay*). To test webhooks locally, expose port 4000 with a tunnel
  (for example `cloudflared tunnel --url http://localhost:4000`) and use that https URL in the webhook.
- **Live keys are refused** unless `PAYMENTS_ALLOW_LIVE=true`. Leave it false until Razorpay KYC, your terms,
  refund policy and GST invoices are ready.
- **Mappls** (MapmyIndia) is not built. `MAPS_PROVIDER` is the switch for adding it later.
- Google bills per request. The server keeps costs small: the pickup → drop route is asked once per load/booking and stored,
  and the live ETA for a trip is re-asked at most every `MAPS_ETA_REFRESH_SECONDS` (default 120 s) no matter how many
  people watch it. Set a budget alert in Google Cloud Billing.

## 2. Maps and ETA

- `MAPS_PROVIDER=none` (default): distance = straight line × 1.3, ETA at an assumed 40 km/h. The app says
  "Rough estimate (straight line, 40 km/h). Road maps are not switched on yet."
- `MAPS_PROVIDER=google`: `POST https://routes.googleapis.com/directions/v2:computeRoutes` from the server
  (traffic-unaware for the base route and polyline, traffic-aware for the live ETA). If Google fails, the estimate is used and labelled.
- Phone map: `react-native-maps`. In Expo Go it is Apple Maps on iPhone and Google Maps on Android, with no key.
  The website uses Google Maps JS when `EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` is set, otherwise OpenStreetMap.
- Choose a Truck shows free trucks at **city level** (the truck's base or last-seen city), never a driver's exact position.

## 3. Driver trip and GPS

Trip steps: **Start Trip → Navigate to Pickup → Goods Loaded → Start Delivery → Complete Trip.**
Stages: `NOT_STARTED → TO_PICKUP → LOADED → TO_DROP → COMPLETED` (booking status stays Accepted until Start Delivery,
then In transit, then Delivered). Navigate opens Google Maps (or Apple Maps) with the destination.

GPS sharing:
- Starts at Start Trip, stops at Complete Trip or cancel. The server refuses fixes once the trip is over (409 `TRACKING_OFF`),
  and the phone stops on that answer too.
- Foreground: every 15 s or 50 m, sent over Socket.IO, or over HTTP if the socket is down.
- **Background (screen off / app closed) needs your own development build. Expo Go cannot do it on iPhone or Android.**
  In Expo Go the trip screen says "Keep GoodsKart open during the trip". The app config already contains the background
  permission strings and the Android foreground-service flag, so a dev build (`npx expo run:ios` / EAS build) turns it on
  with no code change.
- The phone asks "While using" first and only asks for "Always" in a dev build.

## 4. Live tracking (Socket.IO)

- Namespace `/tracking` on the API port. The access token is checked when the socket connects and on every message.
- Only the booking's supplier and driver can join `booking:<id>`; anyone else gets "Booking not found".
- The supplier sees: driver name, truck number, current truck location (plus last updated time), ETA to pickup or to drop,
  Call Driver, shipment status.
- When the trip completes the room is closed and the truck position is no longer returned.
- Single API process today. With more than one API server add the Socket.IO Redis adapter (`REDIS_URL` is reserved).

## 5. Payments

### Straight to the driver: UPI QR or cash (always on, no keys, no fee)

1. The driver saves their UPI ID in Profile → My UPI ID.
2. The customer picks **UPI QR** or **Cash** on Track Shipment.
3. Once the delivery starts, both phones show a QR with the driver's UPI ID and the fare in it (`upi://pay?...`).
4. The driver checks their UPI app (or takes the cash) and taps **received**. Only that marks the fare as paid: no gateway
   is involved, so GoodsKart cannot see the money. The customer's "I have paid" only asks the driver to check.

Limits set by UPI, not by us: apps refuse a QR photo from the gallery above ₹2,000 for person-to-person payments (a camera
scan or typing the UPI ID is fine), and most banks allow ₹1 lakh a day. A "Pay with UPI app" link is left out on purpose:
UPI apps block links that pay a personal UPI ID. Code: `modules/payments/fare.service.ts`, `features/payments/FareCard.tsx`.

### Online gateway (Razorpay test mode, off until its keys are set)

What happens:
1. Supplier taps **Pay** on Track Shipment. The server creates a Razorpay order for the agreed amount (paise) and stores it.
2. The phone opens our hosted checkout page (`/payments/checkout`) in an in-app browser, which loads Razorpay Checkout.
   Works in Expo Go.
3. Razorpay returns `payment_id`, `order_id`, `signature`. The server checks `HMAC_SHA256(order_id|payment_id, key_secret)`,
   then reads the payment back from Razorpay before marking it Paid.
4. The webhook (signature over the raw body with the webhook secret, each event id handled once) keeps the status right
   if the phone closes early, and records refunds.
5. Admin → Payments: transactions, status, Razorpay ids, refund (full or part, with reason), re-check, webhook log.
   Supplier → Profile → Payments: history with refunds.

What it is not:
- **No escrow.** Money goes to GoodsKart's own Razorpay account for that booking. The app says so on the checkout page and in admin.
- No driver payouts yet (needs Razorpay Route or payouts, KYC of drivers, and a policy).
- Nothing is marked paid without Razorpay's signature or Razorpay's own answer. The only manual confirmation is the driver's, for a fare paid straight to them.

Testing in test mode: use Razorpay's test card / UPI details from Razorpay's "Test Card Details" docs page. No real money moves.

## 6. Security summary

- Google, Razorpay and webhook secrets are server-side only. The app receives only the Razorpay **Key Id** inside the checkout page (public by design).
- The checkout page link carries a 30-minute token that can only open that one payment, never sign anyone in.
- Webhook: raw-body HMAC with `timingSafeEqual`, 400 on a bad signature, 503 if the secret is not set, duplicate events ignored.
- Payment status only moves forward (Created → Authorized → Captured → Refunded); amount and order id must match.
- Location: only the booking's parties can read it, only while the trip is live; drivers' exact positions are never shown in truck search.
