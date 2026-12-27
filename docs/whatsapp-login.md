# WhatsApp sign-in

People prove their mobile number by sending a ready-made message to GoodsKart's WhatsApp number. Meta charges only for messages a business sends, and GoodsKart sends none.

## Settings (API)

| Setting | Value |
| --- | --- |
| `PHONE_LOGIN` | `whatsapp` (default), `sms` or `firebase` |
| `WHATSAPP_NUMBER` | GoodsKart's WhatsApp number |
| `WHATSAPP_APP_SECRET` | Meta app > App settings > Basic > App secret |
| `WHATSAPP_VERIFY_TOKEN` | Any words you choose; type the same ones on the Meta webhook page |

Until all three `WHATSAPP_` values are set, the website keeps using SMS. **To change to SMS later, set `PHONE_LOGIN=sms`.** Accounts and numbers stay as they are. [SMS sign-in codes](sms-login.md) explains how the SMS is sent.

## Setting up the number

Use a number that is not on WhatsApp or WhatsApp Business. Its SIM must be able to receive one SMS or call.

1. At <https://developers.facebook.com/apps>, choose **Create app** > **Connect with customers through WhatsApp**, with a business portfolio.
2. In the app, open **Use cases > Customize > Step 2. Production setup > Register your WhatsApp phone number > Add new number**, and confirm the number with the code Meta sends.
3. Set the four settings above on the API and let it restart.
4. On the same Production setup page, open **Configure Webhooks**: callback URL `https://<API address>/api/v1/auth/whatsapp/webhook`, your verify token, **Verify and save**. Then subscribe to **messages**.
5. The wizard does not finish the registration. Run `scripts/connect-whatsapp.ps1`: it registers the number and connects its messages to the app. It asks for the access token and the two IDs shown on **API Setup**.
6. In **App settings > Basic**, add the privacy policy address, an icon and a category. Then choose **Publish**: Meta passes on no real messages, not even yours, until the app is published.
7. Sign in on the website with WhatsApp.

## If a message does not arrive

- The page keeps saying "Waiting": the number is not registered or the app is not connected to the WhatsApp account (step 5), the app is not published (step 6), or **messages** is not subscribed (step 4).
- The API log says "the signature does not match": `WHATSAPP_APP_SECRET` is wrong.
- "Your WhatsApp hides your mobile number": the person has a WhatsApp username, and WhatsApp does not always share their number. They use their password or Google.
