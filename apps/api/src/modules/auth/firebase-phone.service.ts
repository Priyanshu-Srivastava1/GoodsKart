import { Injectable, UnauthorizedException } from '@nestjs/common';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { config } from '../../config/config';

@Injectable()
export class FirebasePhoneService {
  async verify(idToken: string): Promise<string> {
    const name = 'goodskart-phone';
    const app = getApps().find((item) => item.name === name)
      ?? initializeApp({ projectId: config.firebaseProjectId }, name);
    let claims: DecodedIdToken;
    try {
      claims = await getAuth(app).verifyIdToken(idToken);
    } catch {
      throw new UnauthorizedException('Phone verification failed. Request a new code.');
    }
    const phone = claims.phone_number;
    if (claims.firebase?.sign_in_provider !== 'phone' || typeof phone !== 'string' || !/^\+91[6-9]\d{9}$/.test(phone)) {
      throw new UnauthorizedException('Sign in with a verified Indian mobile number.');
    }
    return phone.slice(3);
  }
}
