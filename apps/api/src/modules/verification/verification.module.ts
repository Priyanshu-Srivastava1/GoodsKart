import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  adminDocumentQueueQuerySchema,
  adminVehicleQueueQuerySchema,
  bulkApproveSchema,
  licenceRecordCheckSchema,
  licenceUpdateSchema,
  vehicleRecordCheckSchema,
  verificationConsentSchema,
  verificationLogQuerySchema,
  vehicleReviewSchema,
  type AdminDocumentQueueQuery,
  type AdminVehicleQueueQuery,
  type BulkApproveInput,
  type LicenceRecordCheckInput,
  type LicenceUpdateInput,
  type VehicleRecordCheckInput,
  type VehicleReviewInput,
  type VerificationConsentInput,
  type VerificationLogQuery,
} from '@goodskart/validation';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { config } from '../../config/config';
import { AdminVerificationService } from './admin-verification.service';
import { VerificationService } from './verification.service';

const meta = (req: Request) => ({ ip: req.ip, userAgent: req.headers['user-agent'] });

@Controller()
export class VerificationController {
  constructor(private readonly v: VerificationService) {}

  /** What the app may offer. Provider id and label only: secrets never leave the server. */
  @Get('verification/config')
  config() {
    return this.v.config();
  }

  /** Consent + government record check for one truck. Without a configured provider: manual review. */
  @Roles('DRIVER')
  @Post('me/vehicles/:id/verify')
  verifyVehicle(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(verificationConsentSchema)) body: VerificationConsentInput, @Req() req: Request) {
    return this.v.verifyVehicle(u.sub, id, body, meta(req));
  }

  @Roles('DRIVER')
  @Get('me/licence')
  licence(@CurrentUser() u: AuthUser) {
    return this.v.licence(u.sub);
  }

  @Roles('DRIVER')
  @Patch('me/licence')
  updateLicence(@CurrentUser() u: AuthUser, @Body(new ZodPipe(licenceUpdateSchema)) body: LicenceUpdateInput, @Req() req: Request) {
    return this.v.updateLicence(u.sub, body, meta(req));
  }

  @Roles('DRIVER')
  @Post('me/licence/verify')
  verifyLicence(@CurrentUser() u: AuthUser, @Body(new ZodPipe(verificationConsentSchema)) body: VerificationConsentInput, @Req() req: Request) {
    return this.v.verifyLicence(u.sub, body, meta(req));
  }

  @Roles('DRIVER')
  @Get('verification/sessions/:id')
  session(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.v.session(u.sub, id);
  }

  /**
   * DigiLocker sends the browser here after the driver approves (or cancels). Register this exact URL
   * as the redirect URI on the DigiLocker partner portal. The `state` is our one-time session id.
   */
  @Public()
  @Get('verification/digilocker/callback')
  async digilockerCallback(@Query('state') state = '', @Query('code') code: string | undefined, @Query('error') error: string | undefined, @Res() res: Response) {
    const { sessionId } = await this.v.complete(String(state), code ? String(code) : undefined, error ? String(error) : undefined);
    const back = config.verification.digilocker.appReturnUrl;
    if (back && sessionId) return res.redirect(302, `${back}${back.includes('?') ? '&' : '?'}session=${sessionId}`);
    res
      .status(200)
      .set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" })
      .send(
        '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Apna Vahaan</title>' +
          '<body style="font-family:system-ui;padding:32px;color:#0B1B3F"><h2>Done</h2><p>Go back to the Apna Vahaan app to see the result.</p>' +
          '<p lang="hi">परिणाम देखने के लिए Apna Vahaan ऐप पर वापस जाएँ।</p></body>',
      );
  }
}

@Controller('admin')
@Roles('ADMIN')
export class AdminVerificationController {
  constructor(private readonly admin: AdminVerificationService) {}

  @Get('verification/vehicles')
  vehicles(@Query(new ZodPipe(adminVehicleQueueQuerySchema)) q: AdminVehicleQueueQuery) {
    return this.admin.vehicles(q);
  }

  @Patch('vehicles/:id')
  reviewVehicle(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(vehicleReviewSchema)) body: VehicleReviewInput) {
    return this.admin.reviewVehicle(u.sub, id, body);
  }

  @Post('vehicles/approve')
  @HttpCode(200)
  approveVehicles(@CurrentUser() u: AuthUser, @Body(new ZodPipe(bulkApproveSchema)) body: BulkApproveInput) {
    return this.admin.approveVehicles(u.sub, body.ids);
  }

  /** Result of a look-up the admin did by hand on the Parivahan website. */
  @Post('vehicles/:id/record-check')
  recordVehicleCheck(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(vehicleRecordCheckSchema)) body: VehicleRecordCheckInput) {
    return this.admin.recordVehicleCheck(u.sub, id, body);
  }

  @Post('users/:id/licence-check')
  recordLicenceCheck(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(licenceRecordCheckSchema)) body: LicenceRecordCheckInput) {
    return this.admin.recordLicenceCheck(u.sub, id, body);
  }

  @Get('verification/documents')
  documents(@Query(new ZodPipe(adminDocumentQueueQuerySchema)) q: AdminDocumentQueueQuery) {
    return this.admin.documents(q);
  }

  @Get('verification/history')
  history(@Query(new ZodPipe(verificationLogQuerySchema)) q: VerificationLogQuery) {
    return this.admin.history(q);
  }
}

@Module({
  controllers: [VerificationController, AdminVerificationController],
  providers: [VerificationService, AdminVerificationService],
  exports: [VerificationService],
})
export class VerificationModule {}
