# GoodsKart website (drivers and suppliers)

GoodsKart is now **website first**. Drivers and suppliers use the website in a phone browser or on a computer.
The phone app comes later from the **same code** (`apps/mobile`, Expo Router), so nothing has to be rebuilt.

## The addresses

| What | Who | Sign-in | Address on your laptop |
|---|---|---|---|
| Website | Drivers and suppliers | Google, or mobile number + password (or an SMS code) | <http://localhost:3000> |
| Admin console | GoodsKart staff | Email + password | <http://localhost:3001/admin> |
| API | (used by both) | | <http://localhost:4000/api/v1> |

On a phone on the same Wi-Fi, open `http://<laptop IP>:3000` (for example `http://192.168.1.58:3000`).
The website finds the API on port 4000 of the same address by itself, so no setting is needed.

The admin console has its own port and path on purpose, so no one lands on the email/password page by mistake.
Its sign-in page also has a "Driver or supplier? Open the GoodsKart website" button.

## Start it

```powershell
npm run dev:api      # API on 4000
npm run dev:web      # website on 3000 (opens the browser)
npm run dev:admin    # admin on 3001/admin
```

Or in VS Code: Terminal > Run Task > **GoodsKart: start all** (API + website + admin).
The phone app (Expo Go, port 8081) is a separate task, **GoodsKart: phone app (Expo Go)**, for later.

## Sign-in

Drivers and suppliers create an account with their name, mobile number and a password of their own, and need no SMS for it. "Forgot password?" and "Sign in with an SMS code" do need SMS to be working, as set up below.

"Continue with Google" needs the **Google** provider switched on in Firebase and the website's hostname on the **Authorized domains** list. New people then add their mobile number; people who already have an account connect Google in Profile.

The mobile number can be proven by WhatsApp instead of SMS: see [WhatsApp sign-in](whatsapp-login.md). SMS codes can also come from StartMessaging instead of Firebase: see [SMS sign-in codes](sms-login.md). The rest of this section is about Firebase.

Firebase sends the SMS and verifies the six-digit code. The website sends the resulting ID token to the GoodsKart API, which opens the account for the verified phone number.

1. In [Firebase Authentication](https://console.firebase.google.com/project/goodskart-33e44/authentication), enable **Phone** under **Sign-in method**.
2. Under **Settings**, allow **India** in the SMS region policy and add the website hostname to **Authorized domains** (for example, `goodskart-mobile.vercel.app` and your custom domain). Use an authorized HTTPS site for device testing. Enable billing for real SMS delivery.
3. For development, add a fictional Indian mobile number and six-digit code under the Phone provider's **Phone numbers for testing**. Use that number in the GoodsKart form to exercise sign-in without sending an SMS.
4. The website and API default to project `goodskart-33e44`. To use a separate development project, set `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, and `EXPO_PUBLIC_FIREBASE_APP_ID` before building the website. Set `FIREBASE_PROJECT_ID` on the API to match.

For an Android or iOS build, register `in.goodskart.app` in the same Firebase project. Put `google-services.json` or `GoogleService-Info.plist` in `apps/mobile` for the platform being built. Alternatively set the file path via `GOOGLE_SERVICES_JSON` or `GOOGLE_SERVICE_INFO_PLIST`. Register the Android signing certificate's SHA-1 and SHA-256 fingerprints. For iOS silent verification, configure APNs, push notifications and the remote notification background mode. Build the native app with these settings. Expo Go cannot load the native phone authentication module, so in Expo Go the app signs in with the API's local test codes instead: set `LOCAL_OTP_TOOLS=true` and `OTP_DEV_LOG=true` in `apps/api/.env` and restart the API. This never works against a production API. [Firebase web phone sign-in](https://firebase.google.com/docs/auth/web/phone-auth) · [Native phone sign-in](https://rnfirebase.io/auth/phone-auth)

### Admin panel: Google sign-in

"Continue with Google" opens the same admin account as `ADMIN_EMAIL` and `ADMIN_PASSWORD`, for one Google account only.

1. In [Firebase sign-in providers](https://console.firebase.google.com/project/goodskart-33e44/authentication/providers), enable **Google**.
2. In [Firebase Authentication settings](https://console.firebase.google.com/project/goodskart-33e44/authentication/settings), add the admin hostname (`goodskart-admin.vercel.app`) to **Authorized domains**.
3. On the API, set `ADMIN_GOOGLE_EMAIL` to that Google address. Any other Google account is refused. Empty turns it off.

Turn on 2-Step Verification for that Google account: whoever can open it can open the admin panel.

## What works on the website

- **Address search**: Google or Ola Maps when a server key is set, otherwise our own list (`apps/api/data/in-places.tsv.gz`: 540,000 Indian places, 13,000 PIN codes; [GeoNames](https://www.geonames.org/), CC BY 4.0). To refresh it, see `apps/api/scripts/build-places.mjs`.
- **Maps**: Google Maps when `EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` is set (see docs/google-maps-razorpay-keys.md), otherwise a Leaflet map with OpenStreetMap tiles: pickup/drop pins, the route line and the live truck.
  OpenStreetMap's free tiles are fine for testing and light use. For a busy live site, use a paid tile provider and
  set `EXPO_PUBLIC_MAP_TILE_URL` and `EXPO_PUBLIC_MAP_TILE_ATTRIBUTION` in `apps/mobile/.env`.
- **Driver GPS during a trip**: the browser's location while the trip page is open. The website keeps the phone
  screen on during the trip (Screen Wake Lock), because a sleeping phone stops sending. If the driver leaves the page,
  sharing pauses until they come back. Background sharing with the screen off needs the phone app later.
- **Important: browsers give GPS only to `https://` pages and to `localhost`.** On the laptop (`localhost:3000`)
  it works. A phone opening `http://192.168.1.58:3000` cannot share GPS; the trip page says so plainly. For real
  drivers, put the website on https (see "Going live"). For a quick phone test, an https tunnel works, for example
  `cloudflared tunnel --url http://localhost:3000` (then the API also needs a tunnel and `EXPO_PUBLIC_WEB_API_URL`).
- **Payments (Razorpay)**: "Pay" opens Razorpay's checkout in the same tab and comes back to
  `/payment-done`, which opens the shipment and re-reads the payment from the server. The API accepts the website as a
  return address (in development any localhost / Wi-Fi address; live: `WEBSITE_URL` or `CORS_ORIGINS`).
- **Call / Navigate**: "Call" opens the phone dialer (`tel:`), "Navigate" opens Google Maps directions in a new tab.
- **Uploads** (RC, licence, truck photos): the browser's file picker; on a phone it offers camera or gallery.
- **Add to Home screen**: the site has a web app manifest, so a driver can add GoodsKart to the phone's home screen and
  open it like an app.
- **Refresh / shared links**: any page (for example `/market/track/<id>`) can be opened directly or refreshed.

## Going live (later)

1. `npm run build:web` makes `apps/mobile/dist`, a folder of plain files. Host it on any static host with https
   (Vercel, Netlify, Cloudflare Pages, S3 + CloudFront, or Nginx). Every unknown path must serve `index.html`.
   `npm run start:web` serves the same folder on port 3000 from your laptop to check the build.
2. Put the API on https too, for example `https://api.goodskart.in`, and build the website with
   `EXPO_PUBLIC_WEB_API_URL=https://api.goodskart.in/api/v1`.
3. In `apps/api/.env`: `WEBSITE_URL=https://goodskart.in` (allowed for CORS, live tracking and payment returns) and
   `PUBLIC_API_URL=https://api.goodskart.in/api/v1`.
4. Admin: build `apps/admin` and host it separately (for example `https://admin.goodskart.in/admin`), with
   `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WEBSITE_URL` set.

## Turning it into the phone app later

The screens, sign-in, API client, i18n and trip logic are shared. Platform files already split where needed
(`GKMap.tsx` = native maps, `GKMap.web.tsx` = website map; `trip-location.ts` has the background GPS task for the app).
`npm run dev:mobile` still starts Expo Go. A store build needs an EAS build, Google Maps keys (`app.config.js`) and
`PAYMENTS_APP_RETURN_URL=goodskart://payment-done` (already the default).
