import { Injectable, UnauthorizedException } from '@nestjs/common';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { config } from '../../config/config';

@Injectable()
export class FirebaseGoogleService {
  /** The Google-verified email address behind a Firebase ID token, in lower case. */
  async verify(idToken: string): Promise<string> {
    const name = 'goodskart-google';
    const app = getApps().find((item) => item.name === name)
      ?? initializeApp({ projectId: config.firebaseProjectId }, name);
    let claims: DecodedIdToken;
    try {
      claims = await getAuth(app).verifyIdToken(idToken);
    } catch {
      throw new UnauthorizedException('Google sign-in failed. Please try again.');
    }
    if (claims.firebase?.sign_in_provider !== 'google.com' || claims.email_verified !== true || !claims.email) {
      throw new UnauthorizedException('Sign in with a verified Google account.');
    }
    return claims.email.toLowerCase();
  }
}
