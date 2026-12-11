import { Injectable, Logger } from '@nestjs/common';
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

export const smsSenderProvider = {
  provide: SmsSender,
  useClass: config.sms.provider === 'msg91' ? Msg91SmsSender : ConsoleSmsSender,
};
