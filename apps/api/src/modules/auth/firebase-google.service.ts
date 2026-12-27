import { Injectable, UnauthorizedException } from '@nestjs/common';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { config } from '../../config/config';

export interface GoogleIdentity {
  /** Google's id for the account. Unlike the email it never changes and can't be typed into a profile. */
  id: string;
  email: string;
  name?: string;
}

@Injectable()
export class FirebaseGoogleService {
  /** The Google-verified email address behind a Firebase ID token, in lower case. */
  async verify(idToken: string): Promise<string> {
    return this.email(await this.claims(idToken));
  }

  /** Who a driver or supplier is, from the same kind of token. */
  async identify(idToken: string): Promise<GoogleIdentity> {
    const claims = await this.claims(idToken);
    const email = this.email(claims);
    const id: unknown = claims.firebase.identities?.['google.com']?.[0];
    if (typeof id !== 'string' || !id) throw new UnauthorizedException('Google sign-in failed. Please try again.');
    const name = typeof claims.name === 'string' ? claims.name.trim().slice(0, 80) : '';
    return { id, email, name: name.length >= 2 ? name : undefined };
  }

  private async claims(idToken: string): Promise<DecodedIdToken> {
    const name = 'goodskart-google';
    const app = getApps().find((item) => item.name === name)
      ?? initializeApp({ projectId: config.firebaseProjectId }, name);
    try {
      return await getAuth(app).verifyIdToken(idToken);
    } catch {
      throw new UnauthorizedException('Google sign-in failed. Please try again.');
    }
  }

  private email(claims: DecodedIdToken): string {
    if (claims.firebase?.sign_in_provider !== 'google.com' || claims.email_verified !== true || !claims.email) {
      throw new UnauthorizedException('Sign in with a verified Google account.');
    }
    return claims.email.toLowerCase();
  }
}
