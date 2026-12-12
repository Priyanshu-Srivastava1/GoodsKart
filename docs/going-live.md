# Going live: real payments on GoodsKart

Everything runs on **one small server** (website, admin, API, database, https). The files are in `deploy/`.
Monthly cost: about **₹600/month** for the server plus about **₹800/year** for the domain.

## Ved does (needs your card, ID or signature)

### 1. Buy the server and domain (about ₹600/month + ₹800/year)
1. Go to hostinger.com/in → **VPS Hosting** → **KVM 1** (4 GB RAM is enough). Longer terms are cheaper per month.
2. Server location: **India (Mumbai)**. Operating system: **Ubuntu 24.04** (plain, no control panel).
3. Set a **root password** you keep safe. Do not send it in chat.
4. Buy a domain on the same site (for example `goodskart.in`), or use one you already own.
5. Send Claude the **server IP address** (shown on the VPS page) and the **domain name**.

### 2. Point the domain at the server
In the domain's **DNS** settings add four **A records**, each with the server IP:
`@`, `www`, `api`, `admin`. (Claude can tell you exactly what to click.)

### 3. Fill in your business details for the policy pages
Edit `apps/mobile/legal/details.json` (or send the details to Claude): legal name as on PAN/GST, business type,
registered address, city/state, support email and phone. They must match what you give Razorpay.

### 4. Razorpay KYC (free, 2 to 7 working days)
Razorpay Dashboard → **Activate account**. You need:
- PAN (personal PAN for a proprietorship, business PAN for a company)
- Bank account in the business/your name (cancelled cheque or statement)
- Aadhaar of the owner, GSTIN if you have one (online marketplaces may need GST registration early, so ask a CA)
- Website: `https://<your domain>`. Razorpay checks that it opens and has these pages:
  `/terms.html`, `/privacy.html`, `/refund.html`, `/shipping.html`, `/contact.html` (already built).
- Business category: Logistics / Transport.

Do this **after** the site is live on the domain (step 5), because Razorpay visits it.

### 5. After KYC is approved
Razorpay Dashboard → switch to **Live Mode** → **Account & Settings → API Keys → Generate Key**.
Copy the Key Id and Key Secret straight into the server file `deploy/api.env` (Claude will show you how), not into chat.

## Claude does (on the laptop and the server)

1. Upload the code: `deploy\upload.ps1 -Server <IP>` (asks for the root password).
2. On the server: `bash /root/goodskart/deploy/setup-server.sh` installs Docker, firewall, swap and daily database
   backups, creates the secret files, builds and starts everything, and creates the admin login.
3. Website `https://<domain>`, admin `https://admin.<domain>/admin`, API `https://api.<domain>/api/v1`.
   https certificates are automatic.
4. Razorpay webhook: Dashboard → Account & Settings → **Webhooks** → Add.
   URL `https://api.<domain>/api/v1/payments/webhook`, a secret you choose (same value in `RAZORPAY_WEBHOOK_SECRET`),
   events `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.created`,
   `refund.processed`, `refund.failed`. Add it once in Test Mode and again in Live Mode.
5. Test end to end with **test keys** on the live site, then switch to live keys and set
   `PAYMENTS_ALLOW_LIVE=true`, run `bash deploy/update.sh`, and make one small real payment (₹1 booking) and refund it.

## Also needed before real customers

- **SMS OTP**: live sign-in needs Fast2SMS (`SMS_PROVIDER=fast2sms`) or MSG91 (`SMS_PROVIDER=msg91`) with a
  DLT-registered sender and OTP template (TRAI rule). Fast2SMS: ₹50 free credit, then about ₹0.11 to ₹0.25 per OTP;
  add the sender ID and template in its DLT Manager and copy the message ID into `FAST2SMS_OTP_MESSAGE_ID`.
  Until then `SMS_PROVIDER=console` sends no SMS, so real users can't sign in. DLT registration takes a few days.
- **Static IP**: a VPS keeps the same IP, which covers Razorpay payouts (RazorpayX) later. Normal payment collection
  only needs your website domain approved.
- **Google Maps**: optional. With `MAPS_PROVIDER=none` the site uses free maps. Switch on when Google billing is approved.

## Updating later
Upload again with `upload.ps1`, then on the server `bash /root/goodskart/deploy/update.sh`.
Backups: `/root/goodskart-backups` on the server, one per day, last 14 kept.
