import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { config } from '../../../config/config';

/** Delivers OTP codes. Swap the provider with SMS_PROVIDER; tests replace this class with a capturing fake. */
export abstract class SmsSender {
  abstract sendOtp(phone: string, code: string): Promise<void>;
}

/** Development: no SMS leaves the machine. With OTP_DEV_LOG=true the code is printed to the API console. */
@Injectable()
export class ConsoleSmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');
  async sendOtp(phone: string, code: string) {
    if (config.otp.devLog) this.logger.log(`OTP for +91 ${phone}: ${code}  (dev console sender, nothing was sent)`);
    else this.logger.log(`OTP generated for +91 ${phone.slice(0, 2)}******${phone.slice(-2)} (console sender; set OTP_DEV_LOG=true to see it)`);
  }
}

/**
 * MSG91 Flow API (India DLT-compliant). Needs MSG91_AUTH_KEY and a DLT-approved template whose
 * variable is named `otp` (MSG91_OTP_TEMPLATE_ID).
 */
@Injectable()
export class Msg91SmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');
  async sendOtp(phone: string, code: string) {
    const res = await fetch('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: { authkey: config.sms.msg91AuthKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ template_id: config.sms.msg91TemplateId, short_url: '0', recipients: [{ mobiles: `91${phone}`, otp: code }] }),
    });
    if (!res.ok) {
      this.logger.error(`MSG91 responded ${res.status}: ${await res.text()}`);
      throw new Error('SMS delivery failed');
    }
  }
}

/**
 * Fast2SMS DLT route. Needs FAST2SMS_API_KEY, a DLT sender ID added in Fast2SMS DLT Manager
 * (FAST2SMS_SENDER_ID) and the message ID of a DLT-approved OTP template with exactly one {#var#},
 * the code (FAST2SMS_OTP_MESSAGE_ID).
 */
@Injectable()
export class Fast2SmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');
  async sendOtp(phone: string, code: string) {
    const { fast2smsApiKey, fast2smsSenderId, fast2smsMessageId, fast2smsUrl } = config.sms;
    if (!fast2smsApiKey || !fast2smsSenderId || !fast2smsMessageId) {
      this.logger.error('Fast2SMS is selected but FAST2SMS_API_KEY, FAST2SMS_SENDER_ID or FAST2SMS_OTP_MESSAGE_ID is empty');
      throw new Error('SMS delivery failed');
    }
    const res = await fetch(fast2smsUrl, {
      method: 'POST',
      headers: { authorization: fast2smsApiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        route: 'dlt',
        sender_id: fast2smsSenderId,
        message: fast2smsMessageId,
        variables_values: code,
        numbers: phone,
      }),
    });
    // Fast2SMS can answer 200 with { return: false } on a bad template or empty wallet, so check both.
    const body = (await res.json().catch(() => null)) as { return?: boolean; message?: unknown } | null;
    if (!res.ok || body?.return !== true) {
      this.logger.error(`Fast2SMS responded ${res.status}: ${JSON.stringify(body?.message ?? body)}`);
      throw new Error('SMS delivery failed');
    }
  }
}

/**
 * StartMessaging: Indian numbers, one fixed message text, no DLT registration. Needs only STARTMESSAGING_API_KEY.
 * We send our own code and check it ourselves, so their verify call is not used. https://startmessaging.com/docs/sms/send-sms
 */
@Injectable()
export class StartMessagingSender extends SmsSender {
  private readonly logger = new Logger('SMS');
  async sendOtp(phone: string, code: string) {
    const { startMessagingKey, startMessagingUrl } = config.sms;
    const res = await fetch(`${startMessagingUrl}/otp/send`, {
      method: 'POST',
      headers: { 'x-api-key': startMessagingKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ phoneNumber: `+91${phone}`, variables: { otp: code } }),
      signal: AbortSignal.timeout(15_000),
    }).catch((e: unknown) => {
      this.logger.error(`StartMessaging did not answer: ${String(e)}`);
      throw new Error('SMS delivery failed');
    });
    const body = (await res.json().catch(() => null)) as { success?: boolean; requestId?: string; error?: { code?: string; message?: string } } | null;
    if (res.ok && body?.success) return;
    // UNAUTHORIZED = wrong key, FORBIDDEN = their document check is not finished, INSUFFICIENT_BALANCE = add money.
    this.logger.error(`StartMessaging refused the SMS: ${res.status} ${body?.error?.code} ${body?.error?.message} (request ${body?.requestId})`);
    if (res.status === 400 && body?.error?.code === 'RATE_LIMIT_EXCEEDED') {
      throw new HttpException({ message: 'Too many codes requested. Try again in 5 minutes.', code: 'OTP_RATE_LIMIT' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    throw new Error('SMS delivery failed');
  }
}

const senders = { msg91: Msg91SmsSender, fast2sms: Fast2SmsSender } as const;

export const smsSenderProvider = {
  provide: SmsSender,
  useClass: config.sms.startMessagingKey ? StartMessagingSender : senders[config.sms.provider as keyof typeof senders] ?? ConsoleSmsSender,
};
