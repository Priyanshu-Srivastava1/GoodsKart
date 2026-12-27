# WhatsApp sign-in

People prove their mobile number by sending a ready-made message to GoodsKart's WhatsApp number. Meta charges only for messages a business sends, and GoodsKart sends none.

## Settings (API)

| Setting | Value |
| --- | --- |
| `PHONE_LOGIN` | `whatsapp` (default) or `sms` |
| `WHATSAPP_NUMBER` | GoodsKart's WhatsApp number |
| `WHATSAPP_APP_SECRET` | Meta app > App settings > Basic > App secret |
| `WHATSAPP_VERIFY_TOKEN` | Any words you choose; type the same ones on the Meta webhook page |

Until all three `WHATSAPP_` values are set, the website keeps using SMS. **To change to SMS later, set `PHONE_LOGIN=sms`.** Accounts and numbers stay as they are. SMS then goes through Firebase, which needs billing.

## Setting up the number

Use a number that is not on WhatsApp or WhatsApp Business. Its SIM must be able to receive one SMS or call.

1. At <https://developers.facebook.com/apps>, create an app for **WhatsApp**, with a business portfolio.
2. In the app's WhatsApp settings, add the phone number and confirm it with the code Meta sends.
3. Set the four settings above on the API and let it restart.
4. In the app's WhatsApp > Configuration page, set the callback URL to `https://<API address>/api/v1/auth/whatsapp/webhook`, enter the verify token, and subscribe to **messages**.
5. Register the number and connect it to the app (run `scripts/connect-whatsapp.ps1`, which asks for the access token and two IDs from the WhatsApp > API Setup page).
6. In App settings > Basic, add the privacy policy address, an icon and a category, then publish the app. Unpublished apps only receive messages from people who have a role on the app.
7. Sign in on the website from a phone that has nothing to do with the app.

## If a message does not arrive

- The page keeps saying "Waiting": the number is not registered or the app is not connected to the WhatsApp account (step 5), the app is not published (step 6), or **messages** is not subscribed (step 4).
- The API log says "the signature does not match": `WHATSAPP_APP_SECRET` is wrong.
- "Your WhatsApp hides your mobile number": the person has a WhatsApp username, and WhatsApp does not always share their number. They use their password or Google.
