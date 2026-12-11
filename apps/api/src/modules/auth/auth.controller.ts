import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import {
  adminLoginSchema,
  refreshSchema,
  registerSchema,
  requestOtpSchema,
  verifyOtpSchema,
  type AdminLoginInput,
  type RegisterInput,
  type RequestOtpInput,
  type VerifyOtpInput,
} from '@goodskart/validation';
import { CurrentUser, Public, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { AuthService } from './auth.service';
import { TokenService, type ClientInfo } from './token.service';

export const clientInfo = (req: Request): ClientInfo => ({ ip: req.ip, userAgent: req.headers['user-agent'] });

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
  ) {}

  @Public()
  @Post('otp/request')
  @HttpCode(200)
  requestOtp(@Body(new ZodPipe(requestOtpSchema)) body: RequestOtpInput, @Req() req: Request) {
    return this.auth.requestOtp(body.phone, clientInfo(req));
  }

  @Public()
  @Post('register')
  @HttpCode(200)
  register(@Body(new ZodPipe(registerSchema)) body: RegisterInput, @Req() req: Request) {
    return this.auth.register({ name: body.name, phone: body.phone, email: body.email || undefined }, clientInfo(req));
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  verifyOtp(@Body(new ZodPipe(verifyOtpSchema)) body: VerifyOtpInput, @Req() req: Request) {
    return this.auth.verifyOtp(body.phone, body.code, clientInfo(req));
  }

  @Public()
  @Post('admin/login')
  @HttpCode(200)
  adminLogin(@Body(new ZodPipe(adminLoginSchema)) body: AdminLoginInput, @Req() req: Request) {
    return this.auth.adminLogin(body.email, body.password, clientInfo(req));
  }

  /** Exchange a refresh token for a new access + refresh pair (the old refresh token stops working). */
  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body(new ZodPipe(refreshSchema)) body: { refreshToken: string }, @Req() req: Request) {
    return this.tokens.rotate(body.refreshToken, clientInfo(req));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Body(new ZodPipe(refreshSchema)) body: { refreshToken: string }) {
    await this.tokens.revoke(body.refreshToken);
  }

  /** Sign out on every device. */
  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentUser() u: AuthUser) {
    await this.tokens.revokeAllForUser(u.sub);
  }
}
