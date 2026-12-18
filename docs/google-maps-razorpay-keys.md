# Switching on Google Maps and Razorpay (simple guide)

GoodsKart works without any keys: the map is OpenStreetMap, search uses our list of Indian cities,
and distance/time say "rough estimate". Nothing is made up. Add the keys below and the real
Google map, address search, road route, traffic time and online payment switch on.

You need **two Google keys** (one for the server, one for the website) and **two Razorpay test values**.

---

## Part A. Google Cloud (about 15 minutes)

### 1. Create a project and turn on billing
1. Open https://console.cloud.google.com and sign in.
2. Top bar → project picker → **New project** → name it `GoodsKart` → Create.
3. Left menu → **Billing** → link a billing account (card needed; Google gives a monthly free usage amount).
4. Billing → **Budgets & alerts** → create a budget (for example ₹1,000 a month) so you get an email before any big bill.

### 2. Enable these 4 APIs
Left menu → **APIs & Services → Library**, search each one and press **Enable**:

| API | Used for |
|---|---|
| **Maps JavaScript API** | The map on the website |
| **Places API (New)** | Pickup / drop search (city, PIN code, address) |
| **Geocoding API** | Address of a point you tap on the map, PIN code lookup |
| **Routes API** | Road distance, time, traffic time, other routes, tolls |

### 3. Server key (secret, stays on the API)
1. **APIs & Services → Credentials → Create credentials → API key.** Name it `goodskart-server`.
2. **API restrictions → Restrict key** → tick only **Places API (New)**, **Geocoding API**, **Routes API**.
3. **Application restrictions:** leave *None* while testing on the laptop. When the API runs on a server,
   choose **IP addresses** and add that server's public IP.
4. Save. Put it in `apps/api/.env`:
   ```
   MAPS_PROVIDER=google
   GOOGLE_MAPS_SERVER_KEY=AIza...your server key...
   ```

### 4. Browser key (public, used by the website)
This key is visible in the browser, which is normal. The restrictions are what protect it.
1. **Create credentials → API key.** Name it `goodskart-browser`.
2. **Application restrictions → Websites (HTTP referrers)**, add:
   ```
   http://localhost:3000/*
   http://192.168.1.58:3000/*        (your laptop's LAN address, for testing on the phone)
   https://goodskart.in/*            (your real domain later)
   https://*.goodskart.in/*
   ```
3. **API restrictions → Restrict key** → tick only **Maps JavaScript API**.
4. Save. Put it in `apps/mobile/.env`:
   ```
   EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_KEY=AIza...your browser key...
   ```

### 5. Map ID (optional, recommended)
The truck and pin markers need a Map ID. Without one we use Google's demo Map ID, which works for testing.
For your own: left menu → **Google Maps Platform → Map management → Create Map ID** → type *JavaScript*, *Vector*.
Then in `apps/mobile/.env`:
```
EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID=your-map-id
```

### 6. Restart
Stop and start **dev:api** and **dev:web** (or the "GoodsKart: start all" task). `.env` files are read only at start.

**Check it worked:** open http://localhost:3000, sign in as a supplier → Book a Truck.
The map is Google's, typing "Bhiwandi" shows real addresses, and after choosing both points the route line
follows roads and the time says "with traffic". If the key is wrong, the website quietly falls back to
OpenStreetMap and (in development only) shows an orange note at the bottom of the map.

---

## Part B. Razorpay test keys (about 5 minutes)

1. Sign in at https://dashboard.razorpay.com.
2. Switch the top bar toggle to **Test Mode**.
3. **Account & Settings → API Keys → Generate Test Key.** Copy both values now (the secret is shown only once).
4. Put them in `apps/api/.env`:
   ```
   RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   ```
5. Restart **dev:api**.

**Check it worked:** Book a Truck → last step, the "How you pay" box now says *Test mode*.
After a driver accepts, the Pay button on Track Shipment opens Razorpay. Use Razorpay's test card/UPI
details (Razorpay docs: "Test Card Details"). No real money moves in test mode.

Optional: the webhook secret (`RAZORPAY_WEBHOOK_SECRET`) needs a public https address for the API, so leave it
until you deploy. Steps are in `docs/maps-tracking-payments.md`, section 1.
Live keys (`rzp_live_...`) are refused until `PAYMENTS_ALLOW_LIVE=true`.

---

## What each key unlocks

| Missing | What you see instead |
|---|---|
| Browser key | OpenStreetMap map (still works: pins, route line, live truck) |
| Server key | Search over our own list of towns, villages and PIN codes (no shops or house numbers), "rough estimate" distance and time (straight line × 1.3 at 40 km/h), no tolls, no traffic |
| Razorpay keys | "Online payment is not switched on yet" (no fake Pay button) |

## Safety rules
- Never put the **server key** or **Razorpay secret** in `apps/mobile/.env` or anywhere in the website. Only `EXPO_PUBLIC_...` values go to the browser.
- Don't commit `.env` files or send them in chat.
- If a key leaks: Google Cloud → Credentials → the key → **Regenerate key**; Razorpay → API Keys → **Regenerate**.
- Toll amounts appear only when Google returns them for that route; otherwise the app says "Toll estimate not available".

---

## Testing live GPS (no driving needed)

**A. Driver's own truck on the map (browser GPS)**
1. Open http://localhost:3000 in Chrome, sign in as a driver, go to Home.
2. Press the location button on the map (round button, right side) and allow location. Your truck appears and the
   button turns blue: the map now follows you. Drag the map to stop following; press the button again to recenter.
3. To fake movement on the laptop: Chrome DevTools (F12) → ⋮ → More tools → **Sensors** → Location → pick a city or
   type latitude/longitude, change it a few times. The truck moves and turns towards the direction of travel.
4. On a phone over Wi-Fi (http://192.168.x.x:3000) browsers block GPS because it is not https. Use the laptop,
   or open the site over https (for example a `cloudflared` tunnel) to test on the phone.

**B. Supplier watching a booked truck (GPS simulator, development only)**
1. In the local `apps/api/.env`, set `LOCAL_OTP_TOOLS=true` and `OTP_DEV_LOG=true` for the simulator. Restart dev:api.
2. Book a load and let a driver accept it. As the driver, open the trip and press **Start Trip** (and later Goods Loaded / Start Delivery).
3. In a new terminal: `npm run gps:simulate -- --phone <driver mobile number>`
   It signs in as that driver with the dev code and sends a GPS point every 2 seconds along the route
   (`--step 300` metres, `--every 2` seconds; `--booking <id>` to choose a trip). Every point is printed with `[sim]`.
4. As the supplier, open Track Shipment: the truck slides and turns, "Updated … (just now)" ticks, km to go drops.
   Press the location button to follow the truck. Turn Wi-Fi off to see the "Reconnecting / offline" message.
5. Ctrl+C stops it. Real phones use the same API, with the same checks (accuracy, impossible jumps, outside India, trip must be live).

**Browser limits (be aware):** a website cannot share GPS reliably when the screen is off or another app is in front.
The driver should keep the trip page open. Background GPS needs the phone app build later; the server API is already the same.
