import { Body, Controller, Get, Header, Headers, HttpCode, NotFoundException, Post, Query, Req, UseGuards, type RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import {
  adminLoginSchema,
  firebasePhoneSchema,
  firebaseTokenSchema,
  passwordSignInSchema,
  passwordSignUpSchema,
  refreshSchema,
  registerSchema,
  requestOtpSchema,
  verifyOtpSchema,
  whatsappFinishSchema,
  type AdminLoginInput,
  type FirebasePhoneInput,
  type PasswordSignInInput,
  type PasswordSignUpInput,
  type RegisterInput,
  type RequestOtpInput,
  type VerifyOtpInput,
  type WhatsappFinishInput,
} from '@goodskart/validation';
import { CurrentUser, Public, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { phoneLoginMethod } from '../../config/config';
import { AuthService } from './auth.service';
import { TokenService, type ClientInfo } from './token.service';
import { WhatsappLoginService } from './whatsapp-login.service';

/**
 * On Render, req.ip is one of Render's own proxies, shared by all visitors. Cloudflare, which Render puts in front of every
 * service, always overwrites CF-Connecting-IP with the visitor's address. Elsewhere anyone could fake that header.
 */
const visitorAddress = (req: Request) => (process.env.RENDER && req.get('cf-connecting-ip')) || req.ip;

export const clientInfo = (req: Request): ClientInfo => ({ ip: visitorAddress(req), userAgent: req.headers['user-agent'] });

// Kept for the integration suite and local GPS simulator. Never issue local OTPs on a deployed API.
const localOtpTools = () => process.env.NODE_ENV === 'test' || (process.env.NODE_ENV !== 'production' && process.env.LOCAL_OTP_TOOLS === 'true');
const allowWhen = (allowed: () => boolean) => ({
  canActivate() {
    if (allowed()) return true;
    throw new NotFoundException();
  },
});
const localOtpGuard = allowWhen(localOtpTools);
/** Our own SMS codes: also on a deployed API, once an SMS service is connected. */
const otpGuard = allowWhen(() => localOtpTools() || phoneLoginMethod() === 'otp');

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly whatsapp: WhatsappLoginService,
  ) {}

  @Public()
  @Get('phone-login')
  phoneLogin() {
    return { method: phoneLoginMethod() };
  }

  @Public()
  @Post('whatsapp/start')
  @HttpCode(200)
  whatsappStart(@Body(new ZodPipe(requestOtpSchema)) body: RequestOtpInput, @Req() req: Request) {
    return this.whatsapp.start(body.phone, clientInfo(req).ip);
  }

  @Public()
  @Post('whatsapp/finish')
  @HttpCode(200)
  whatsappFinish(@Body(new ZodPipe(whatsappFinishSchema)) body: WhatsappFinishInput, @Req() req: Request) {
    return this.auth.whatsappFinish(body.secret, clientInfo(req), body.newPassword);
  }

  /** Meta calls this once, when the webhook address is saved on its page. */
  @Public()
  @Get('whatsapp/webhook')
  @Header('Content-Type', 'text/plain')
  whatsappWebhookCheck(@Query() query: Record<string, unknown>) {
    return this.whatsapp.webhookChallenge(query);
  }

  /** Every message people send to our WhatsApp number. */
  @Public()
  @Post('whatsapp/webhook')
  @HttpCode(200)
  async whatsappWebhook(@Req() req: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature?: string) {
    await this.whatsapp.receive(req.rawBody, signature);
    return { ok: true };
  }

  @Public()
  @Post('firebase/phone')
  @HttpCode(200)
  firebasePhone(@Body(new ZodPipe(firebasePhoneSchema)) body: FirebasePhoneInput, @Req() req: Request) {
    return this.auth.firebaseLogin(body.idToken, clientInfo(req), body.newPassword);
  }

  @Public()
  @Post('google')
  @HttpCode(200)
  googleLogin(@Body(new ZodPipe(firebaseTokenSchema)) body: { idToken: string }, @Req() req: Request) {
    return this.auth.googleLogin(body.idToken, clientInfo(req));
  }

  @Public()
  @Post('password/sign-up')
  @HttpCode(200)
  passwordSignUp(@Body(new ZodPipe(passwordSignUpSchema)) body: PasswordSignUpInput, @Req() req: Request) {
    return this.auth.passwordSignUp(body, clientInfo(req));
  }

  @Public()
  @Post('password/sign-in')
  @HttpCode(200)
  passwordSignIn(@Body(new ZodPipe(passwordSignInSchema)) body: PasswordSignInInput, @Req() req: Request) {
    return this.auth.passwordSignIn(body.phone, body.password, clientInfo(req));
  }

  @Public()
  @Post('otp/request')
  @UseGuards(otpGuard)
  @HttpCode(200)
  requestOtp(@Body(new ZodPipe(requestOtpSchema)) body: RequestOtpInput, @Req() req: Request) {
    return this.auth.requestOtp(body.phone, clientInfo(req));
  }

  @Public()
  @Post('register')
  @UseGuards(localOtpGuard)
  @HttpCode(200)
  register(@Body(new ZodPipe(registerSchema)) body: RegisterInput, @Req() req: Request) {
    return this.auth.register({ name: body.name, phone: body.phone, email: body.email || undefined }, clientInfo(req));
  }

  @Public()
  @Post('otp/verify')
  @UseGuards(otpGuard)
  @HttpCode(200)
  verifyOtp(@Body(new ZodPipe(verifyOtpSchema)) body: VerifyOtpInput, @Req() req: Request) {
    return this.auth.verifyOtp(body.phone, body.code, clientInfo(req), body.newPassword);
  }

  @Public()
  @Post('admin/login')
  @HttpCode(200)
  adminLogin(@Body(new ZodPipe(adminLoginSchema)) body: AdminLoginInput, @Req() req: Request) {
    return this.auth.adminLogin(body.email, body.password, clientInfo(req));
  }

  @Public()
  @Post('admin/google')
  @HttpCode(200)
  adminGoogleLogin(@Body(new ZodPipe(firebaseTokenSchema)) body: { idToken: string }, @Req() req: Request) {
    return this.auth.adminGoogleLogin(body.idToken, clientInfo(req));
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
