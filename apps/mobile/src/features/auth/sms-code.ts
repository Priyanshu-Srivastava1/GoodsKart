import { requestPhoneCode } from './firebase-phone';
import { requestServerCode } from './phone-challenge';
import { phoneLoginMethod } from './whatsapp-login';

/** Sends the SMS code, through our API or through Firebase: the server picks. */
export async function requestSmsCode(phone: string) {
  return (await phoneLoginMethod()) === 'otp' ? requestServerCode(phone) : requestPhoneCode(phone);
}
