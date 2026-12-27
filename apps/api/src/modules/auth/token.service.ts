import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import type { RoleName, TokenPair } from '@goodskart/shared-types';
import { config } from '../../config/config';
import { randomToken, sha256 } from '../../common/crypto';
import type { AuthUser } from '../../common/auth';
import { PrismaService } from '../../prisma/prisma.service';

export interface ClientInfo {
  ip?: string;
  userAgent?: string;
}

const signedOut = () => new UnauthorizedException({ message: 'Please sign in again.', code: 'SIGNED_OUT' });

/**
 * Access tokens: short-lived JWTs (15 min) carrying user id + roles.
 * Refresh tokens: random 48-byte strings, stored as SHA-256, 30-day expiry, rotated on every use.
 * Presenting an already-rotated refresh token revokes the whole login family (token theft defence).
 */
@Injectable()
export class TokenService {
  private readonly logger = new Logger('Tokens');
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async issue(userId: string, roles: RoleName[], client: ClientInfo, familyId: string = randomUUID()): Promise<TokenPair> {
    const refreshToken = randomToken();
    const refreshExpires = new Date(Date.now() + config.jwt.refreshTtlDays * 86_400_000);
    await this.prisma.refreshToken.create({
      data: { userId, familyId, tokenHash: sha256(refreshToken), expiresAt: refreshExpires, ip: client.ip, userAgent: client.userAgent?.slice(0, 200) },
    });
    return { ...this.access(userId, roles, familyId), refreshToken, refreshTokenExpiresAt: refreshExpires.toISOString() };
  }

  private access(userId: string, roles: RoleName[], familyId: string) {
    const payload: AuthUser = { sub: userId, roles, sid: familyId };
    const accessToken = this.jwt.sign(payload, { secret: config.jwt.accessSecret, expiresIn: config.jwt.accessTtlSeconds });
    return { accessToken, accessTokenExpiresAt: new Date(Date.now() + config.jwt.accessTtlSeconds * 1000).toISOString() };
  }

  async rotate(refreshToken: string, client: ClientInfo): Promise<TokenPair> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: { include: { roles: true } } },
    });
    if (!row) throw new UnauthorizedException({ message: 'Please sign in again.', code: 'REFRESH_INVALID' });
    if (row.revokedAt) {
      // Reuse of a rotated token: someone else may hold this session. Kill the whole family.
      await this.revokeFamily(row.familyId);
      this.logger.warn(`Refresh token reuse detected for user ${row.userId}; session family revoked`);
      throw new UnauthorizedException({ message: 'Please sign in again.', code: 'REFRESH_REUSED' });
    }
    if (row.expiresAt.getTime() < Date.now() || row.user.status !== 'ACTIVE') {
      throw new UnauthorizedException({ message: 'Please sign in again.', code: 'REFRESH_EXPIRED' });
    }
    const roles = row.user.roles.map((r) => r.role);
    const pair = await this.issue(row.userId, roles, client, row.familyId);
    const next = await this.prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: sha256(pair.refreshToken) } });
    // Conditional update so two concurrent refreshes can't both succeed.
    const res = await this.prisma.refreshToken.updateMany({
      where: { id: row.id, revokedAt: null },
      data: { revokedAt: new Date(), replacedById: next.id },
    });
    if (res.count !== 1) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException({ message: 'Please sign in again.', code: 'REFRESH_REUSED' });
    }
    return pair;
  }

  /** Re-issue for the same login after roles change (e.g. role selection). */
  async reissue(userId: string, familyId: string, client: ClientInfo): Promise<TokenPair> {
    const roles = (await this.prisma.userRole.findMany({ where: { userId } })).map((r) => r.role);
    // A login that was signed out must not come back through an access token that has a few minutes left.
    if ((await this.revokeFamily(familyId)).count === 0) throw signedOut();
    return this.issue(userId, roles, client, familyId);
  }

  /** Access tokens outlive a sign-out by up to 15 minutes. Call this before anything that would let the holder back in. */
  async assertSignedIn(userId: string, familyId: string) {
    const live = await this.prisma.refreshToken.findFirst({ where: { userId, familyId, revokedAt: null }, select: { id: true } });
    if (!live) throw signedOut();
  }

  async revoke(refreshToken: string) {
    await this.prisma.refreshToken.updateMany({ where: { tokenHash: sha256(refreshToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  revokeFamily(familyId: string) {
    return this.prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  /** `keepFamilyId`: the login that stays signed in. */
  revokeAllForUser(userId: string, keepFamilyId?: string) {
    return this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null, ...(keepFamilyId ? { NOT: { familyId: keepFamilyId } } : {}) },
      data: { revokedAt: new Date() },
    });
  }
}
