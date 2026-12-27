# SMS sign-in codes

The website can send its 6-digit sign-in code in two ways:

- **StartMessaging**: this API sends and checks the code. It costs ₹0.25 per delivered SMS and needs no DLT registration (their price and rules on 27 December 2026).
- **Firebase**: Google sends and checks the code. It needs billing. See [website.md](website.md).

## Switching on StartMessaging

1. Sign up at <https://startmessaging.com> and finish their mobile number and document check. Until it is approved, they refuse every SMS.
2. On their dashboard, create an API key (it starts with `sm_live_`). Leave its IP allow list empty: Render's free plan has no fixed address.
3. Set `STARTMESSAGING_API_KEY` on the API and let it restart. Keep the key out of the code.
4. On the website, choose **Sign in with an SMS code** and use your own number.

## Settings (API)

| Setting | Value |
| --- | --- |
| `STARTMESSAGING_API_KEY` | Empty = StartMessaging is off |
| `PHONE_LOGIN` | `whatsapp` (default): [WhatsApp](whatsapp-login.md) once it is set up, SMS until then. `sms`: always SMS. `firebase`: SMS through Firebase even when the key is set |
| `OTP_MAX_PER_HOUR` | Codes for one number in an hour (5), at least 30 seconds apart |
| `OTP_MAX_PER_ADDRESS_HOUR` | Codes for one visitor (internet address) in an hour (20). Many phones on one mobile network can share an address |
| `OTP_MAX_PER_DAY` | Codes for the whole site in 24 hours (200, at most ₹50) |

When the daily limit is reached, passwords and Google still work and the API log says "Daily limit reached".

## If no SMS arrives

The API log shows StartMessaging's reason:

- `UNAUTHORIZED`: the key is wrong, or an IP allow list is set.
- `FORBIDDEN`: their check of your number or documents is not finished.
- `INSUFFICIENT_BALANCE`: add money on their dashboard.
- `RATE_LIMIT_EXCEEDED`: more than 3 codes to one number in 5 minutes.

No error in the log means they accepted the SMS: look at its delivery status on their dashboard.
