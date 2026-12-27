# Truck (RC) and driving licence verification

This page says what GoodsKart does today, why it does not call Vahan or Sarathi directly, and exactly what is needed to switch on a live government record check.

**Short version.** Everything works today in manual mode: drivers upload the RC and licence, an admin approves or rejects with a reason, and every step is logged. The online record check is built as a pluggable adapter. It ships with a DigiLocker adapter that stays **off** until GoodsKart has approved DigiLocker partner credentials. When DigiLocker is on, clean matches are approved automatically (section 2a) and everything else waits for an admin. Until then an admin decides.

Research was done on 10 Dec 2026. Government access rules change often, so re-check the sources below before you apply.

## 1. What is (and is not) available

| Route | Who can use it | What it needs | Used here? |
| --- | --- | --- | --- |
| Parivahan website (vahan.parivahan.gov.in, sarathi) | Citizens, by hand | CAPTCHA, OTP | **By hand only** (section 1a). Scraping it or bypassing the CAPTCHA is not allowed, and we never do it. |
| Direct Vahan / Sarathi API from NIC | Entities approved by MoRTH under the Vahan/Sarathi Data Sharing Policy (notified 18 Aug 2025) | MoRTH approval of each field and purpose, owner consent by Aadhaar-authenticated OTP to the registered mobile, yearly renewal, CERT-In empanelled security audit every year, data kept in India, no resale, IP whitelisting and keys | Not yet. An adapter can be added once approval exists (section 5). |
| API Setu "Transport" APIs (`apisetu.gov.in/transport/v3`: `/rvcer/certificate`, `/drvlc/certificate`, `/fitcer`, `/vhinsc`, `/vhtax`) | DigiLocker requesters registered on API Setu | `X-APISETU-CLIENTID` and `X-APISETU-APIKEY` headers, and a body whose `certificateParameters` **require the person's Aadhaar number (UID)**, full name and date of birth or chassis number, plus a consent artifact | **No.** We would have to collect Aadhaar numbers, which goes against our rule "never collect Aadhaar". |
| DigiLocker Authorized Partner API (OAuth 2.0 + PKCE, `api.digitallocker.gov.in/public`) | Organisations onboarded as DigiLocker requesters / authorised partners | Client ID and secret from the partner portal (API Setu registration, needs a GSTN), a registered https redirect URI, approved purpose and consent text | **Yes, built.** Off until credentials are set. |
| Private aggregators (Cashfree, Surepass, Signzy, Perfios and others) that offer "RC verification" APIs | Their customers | Commercial contract | Not built. In an RTI reply dated 16 Oct 2026, NIC said sharing Vahan data with private entities "was discontinued with effect from 01.10.2026" on MoRTH's directions. Check that a vendor has current MoRTH authorisation before signing. |

Sources:
- MoRTH Vahan/Sarathi data sharing policy summaries: Khaitan & Co Ergo (Aug 2025), MediaNama (28 Aug 2025), Perfios blog.
- Internet Freedom Foundation, 20 Oct 2026: NIC's RTI reply on the end of sharing with private entities.
- API Setu transport OpenAPI spec (directory.apisetu.gov.in/api-collection/transport; the same spec is on apis.guru).
- DigiLocker Authorized Partner API Specification v1.11 and the DigiLocker partner FAQ (there is no separate public sandbox; testing uses the approved client against real accounts).

## 1a. Checking by hand on Parivahan (works today)

1. On the admin Verification page (trucks) or a driver's page (licence), press **Check on Parivahan**. It copies the number and opens parivahan.gov.in in a new tab.
2. The admin signs in there, passes the CAPTCHA and looks the number up. GoodsKart sends nothing to Parivahan.
3. Back on the admin page, the admin picks **Record matches**, **No record** or **Does not match**, and can add the status and validity dates. It is stored with `registrySource = parivahan` and logged with the admin's name.

This never approves anything. It also does not count as RC evidence (`hasRcEvidence`): a public look-up shows that a truck number exists, not that the truck belongs to this driver, so an RC upload is still needed. If the driver changes the number, the check is refused or cleared. Drivers get a link to parivahan.gov.in to see their own record.

## 2. How the DigiLocker check works

1. The driver opens **Verify truck** or **Driving licence**, reads the consent text (English or Hindi, version `v1-2026-12`) and ticks **I agree**.
2. The app calls `POST /me/vehicles/:id/verify` or `POST /me/licence/verify`. The API checks the consent version and the limit of 10 checks a day, stores a `VerificationConsent` row, and logs `CONSENT_GIVEN` and `CHECK_STARTED`.
3. The API creates a short-lived `VerificationSession` (15 minutes) with a PKCE code verifier and returns a DigiLocker authorize URL. The session id is the OAuth `state`.
4. The driver signs in **on DigiLocker's own page** (Aadhaar OTP, if any, is entered there; GoodsKart never sees it) and allows sharing.
5. DigiLocker redirects to `GET /api/v1/verification/digilocker/callback`. The API exchanges the code (with the PKCE verifier and client secret, server side only), lists issued documents, downloads only the RC (`RVCER`) or licence (`DRVLC`) XML whose number matches the one on GoodsKart, then **revokes the token**. The token is never stored.
6. The API keeps only the whitelisted fields (section 4), sets the record check to `MATCHED`, `NOT_FOUND`, `MISMATCH` (number or name differs) or `UNAVAILABLE`, and logs `CHECK_RESULT` with the field names kept.
7. The app polls `GET /verification/sessions/:id` and shows the result, with "Not available from this source" for fields DigiLocker does not give (vehicle category and permit are not in the RC XML).
8. If every rule in section 2a passes, the driver and truck are approved at once. Otherwise they stay **Pending** and the admin card says why.

With `VERIFICATION_PROVIDER=none`, or any DigiLocker value missing, step 2 records the consent, returns `UNAVAILABLE`, and the app shows "Online check is not switched on yet. Upload a clear photo or PDF. Our team checks it."

## 2a. Automatic approval

Code: `apps/api/src/modules/verification/auto-approve.ts`. It works only on records the driver shared from DigiLocker, never on uploads or Parivahan look-ups. `VERIFICATION_AUTO_APPROVE=false` turns it off.

- **Driver**: licence number matches, the full name is the account name, status Active, not expired, and a class for goods vehicles.
- **Truck**: the driver passes the above, the RC number matches, the RC owner's full name is the account name, RC Active, "Goods" class, and fitness and insurance dates are present and not over.
- **Size**: a light licence (LMV and similar) is enough only up to 3 tonnes of load. Anything bigger needs TRANS, HGMV, HMV or HTV. Tankers always go to an admin.
- **To an admin**: anything missing, unknown or different, for example a driver who drives someone else's truck. An admin's rejection is never overruled.
- Changing the account name clears shared records. Changing the size of an automatically approved truck sends it back to the queue.
- Each one is logged as `AUTO_APPROVED` with no admin name.
- Not covered: DigiLocker's licence document has no separate transport expiry, and approvals are not re-checked when insurance or fitness runs out later.

Until DigiLocker is on, the admin Verification page shows only trucks that have an RC (**Ready to check**), keeps the rest under **Waiting for RC**, and can approve several at once.

## 3. Switching on DigiLocker: checklist

What GoodsKart (the company) has to do. None of this can be done from code.

1. **Register on API Setu / the DigiLocker partner portal** as a requester (partners.digitallocker.gov.in, via apisetu.gov.in). The onboarding SOP (NeGD, 5 June 2024) accepts proprietorships registered with MSME, and lists CIN, GSTIN, PAN and Udyam as the numbers it verifies. It does not say whether Udyam and PAN are enough without a GSTIN, so ask API Setu first. You also need a working website, an email on your own domain and a digital signature. Sign up: partners.apisetu.gov.in/signup.
2. **Describe the use case**: "Verify a truck driver's vehicle registration and driving licence before they can take freight loads on GoodsKart." Ask for the `RVCER` (vehicle registration) and `DRVLC` (driving licence) document types, issued by the Ministry of Road Transport and Highways.
3. **Submit the consent text** from `packages/shared-types/src/verification.ts` (both languages). If DigiLocker asks for changes, update the text and bump `VERIFICATION_CONSENT_VERSION`; the API then refuses old consents.
4. **Register the redirect URI** exactly: `https://<your API domain>/api/v1/verification/digilocker/callback`. It must be https in production.
5. **Get the client ID and client secret.** Keep the secret only in the API server's environment or a secret manager. It is never sent to the app or the admin site.
6. **Meet the security conditions** DigiLocker or MoRTH set for your approval. Typically: hosting in India, a CERT-In empanelled security audit, a privacy policy that names the purpose and retention, and a way for users to ask for deletion.
7. **Set the environment** on the API server:

   ```env
   VERIFICATION_PROVIDER=digilocker
   DIGILOCKER_BASE_URL=https://api.digitallocker.gov.in/public
   DIGILOCKER_CLIENT_ID=<from the partner portal>
   DIGILOCKER_CLIENT_SECRET=<from the partner portal>
   DIGILOCKER_REDIRECT_URI=https://<your API domain>/api/v1/verification/digilocker/callback
   DIGILOCKER_APP_RETURN_URL=goodskart://verification-done   # optional; empty shows a "go back to the app" page
   VERIFICATION_MAX_CHECKS_PER_DAY=10
   VERIFICATION_AUTO_APPROVE=true
   ```

8. **Restart the API** and open the admin Verification page. The badge changes from "Record checks off" to "Record checks on · DigiLocker".
9. **Test with your own account** (DigiLocker has no public sandbox): add your own truck number in the app, run the check, confirm the fields, then check the Verification history tab. If DigiLocker's live XML differs from v1.11 (attribute names), adjust `parseRc` / `parseDl` in `apps/api/src/modules/verification/providers/digilocker.provider.ts`.

## 4. What is stored, and security rules

Stored after a check (columns on `Vehicle` and `DriverProfile`):
- RC: registration number, registration date, vehicle class, vehicle category, manufacturer, model, fuel type, registration status, insurance valid till, fitness valid till, permit type and valid till (null when the source does not give them).
- Licence: licence number, status, issue date, valid from, valid till (non-transport and transport), vehicle classes, issued by, and a yes/no for whether the name matches the GoodsKart account.
- Never stored: owner name or address, chassis or engine number, date of birth, photo, Aadhaar number, OTPs, DigiLocker tokens or the raw XML.

Logs (`VerificationLog`): every consent, check start, check result, upload, admin approval or rejection (with the reason) and detail correction, with who did it (and the IP address for consents and checks). Licence numbers are masked in the log (`MH12*******3741`).

Rules the code enforces:
- No scraping of Parivahan and no CAPTCHA bypass: the only outbound calls are to the configured DigiLocker API.
- No Aadhaar collection: Aadhaar was removed from the driver's document list, and the API Setu routes that need a UID are not used.
- Secrets are read from the API environment only. The app and admin get `GET /verification/config`, which says only whether a check is on and which provider.
- Consent is versioned and recorded before any call. Checks are limited to 10 a day per user.
- Only the driver who owns a truck can check it; only admins can see the queues and history.
- A record check changes the truck or KYC status only through the rules in section 2a. An admin approves a truck only if it has an RC upload that is not rejected, or a matched DigiLocker record (else 400 `NO_RC_EVIDENCE`). Approving the truck also approves its waiting RC files. A driver can be verified only with a driving licence upload that is not rejected, or a matched DigiLocker licence (else 400 `NO_LICENCE_EVIDENCE`). Verifying a driver's KYC approves only the pending trucks with that evidence.
- A look-up an admin did by hand on Parivahan can be saved as "matches" only with the status and at least one date. The admin panel shows it as "Checked by hand", and the driver sees that our team looked it up, never "Found in the government record".
- Changing a truck's registration number clears its record check and sends it back to review. Changing the licence number clears the licence record check.

## 5. Adding another provider (for example a direct MoRTH/NIC API)

1. Create `apps/api/src/modules/verification/providers/<name>.provider.ts` implementing `VerificationProvider` from `provider.ts`. Use `mode: 'direct'` and implement `check(subject)` for a server-to-server API, or `mode: 'redirect'` with `authorizeUrl` and `complete` for a consent redirect.
2. Return only the fields in `VehicleRegistryDetails` / `LicenceRegistryDetails`. Leave a field `null` when the provider does not return it, so the app shows "Not available from this source".
3. Register it in `providers/index.ts` and return `null` when any credential is missing.
4. Add its env vars to `config.ts` and `.env.example`.
5. Copy `test/verification-digilocker.e2e.test.ts` with a local stub of the provider.

## 6. Testing without credentials

- `npm run test:api` runs `verification-manual.e2e.test.ts` (provider off: consent, uploads, admin approve/reject rules, history) and `verification-digilocker.e2e.test.ts`, which runs a **local stub** of the DigiLocker API on port 4791 and checks PKCE, token revocation, the field whitelist, replayed and cancelled sessions, NOT_FOUND, MATCHED and a name MISMATCH.
- The "DigiLocker (test stub)" screenshots in the delivery come from that kind of local stub with made-up test data. They are not real government records.
- Note: the API tests use the same database as `npm run dev:api`, so they leave test drivers in the dev database (as before this change).
