import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  acceptLoadSchema,
  bookingStatusUpdateSchema,
  inviteSchema,
  loadMarketQuerySchema,
  myBookingsQuerySchema,
  postLoadSchema,
  returnLoadsQuerySchema,
  quoteSchema,
  supplierLoadsQuerySchema,
  type BookingStatusUpdateInput,
  type LoadMarketQuery,
  type MyBookingsQuery,
  type PostLoadInput,
  type QuoteInput,
  type ReturnLoadsQuery,
  type SupplierLoadsQuery,
} from '@goodskart/validation';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth';
import type { UploadedFileLike } from '../../common/media';
import { ZodPipe } from '../../common/zod.pipe';
import { config } from '../../config/config';
import { TrackingModule } from '../tracking/tracking.module';
import { LoadsService } from './loads.service';

const Id = new ParseUUIDPipe();

/** Supplier side of the load marketplace: post goods, photos, offers received, truck requests. */
@Controller('loads')
export class SupplierLoadsController {
  constructor(private readonly loads: LoadsService) {}

  @Post()
  @Roles('SUPPLIER')
  post(@CurrentUser() u: AuthUser, @Body(new ZodPipe(postLoadSchema)) body: PostLoadInput) {
    return this.loads.post(u.sub, body);
  }

  @Get('mine')
  @Roles('SUPPLIER')
  mine(@CurrentUser() u: AuthUser, @Query(new ZodPipe(supplierLoadsQuerySchema)) q: SupplierLoadsQuery) {
    return this.loads.mine(u.sub, q);
  }

  @Get('mine/:id')
  @Roles('SUPPLIER')
  detail(@CurrentUser() u: AuthUser, @Param('id', Id) id: string) {
    return this.loads.supplierDetail(u.sub, id);
  }

  @Post(':id/photos')
  @Roles('SUPPLIER')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: config.uploads.maxBytes, files: 1 } }))
  addPhoto(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @UploadedFile() file: UploadedFileLike | undefined) {
    return this.loads.addPhoto(u.sub, id, file);
  }

  @Delete(':id/photos/:photoId')
  @Roles('SUPPLIER')
  @HttpCode(204)
  removePhoto(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Param('photoId', Id) photoId: string) {
    return this.loads.removePhoto(u.sub, id, photoId);
  }

  @Post(':id/cancel')
  @Roles('SUPPLIER')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id', Id) id: string) {
    return this.loads.cancel(u.sub, id);
  }

  @Post(':id/quotes/:quoteId/accept')
  @Roles('SUPPLIER')
  @HttpCode(200)
  acceptQuote(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Param('quoteId', Id) quoteId: string) {
    return this.loads.acceptQuote(u.sub, id, quoteId);
  }

  @Post(':id/quotes/:quoteId/decline')
  @Roles('SUPPLIER')
  @HttpCode(200)
  declineQuote(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Param('quoteId', Id) quoteId: string) {
    return this.loads.declineQuote(u.sub, id, quoteId);
  }

  @Post(':id/invites')
  @Roles('SUPPLIER')
  @HttpCode(200)
  invite(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(inviteSchema)) body: { vehicleId: string }) {
    return this.loads.invite(u.sub, id, body.vehicleId);
  }
}

/** Driver side: browse, save, reject, accept, quote, contact. Declared after the supplier routes so /loads/mine wins over /loads/:id. */
@Controller('loads')
@Roles('DRIVER')
export class DriverLoadsController {
  constructor(private readonly loads: LoadsService) {}

  @Get()
  market(@CurrentUser() u: AuthUser, @Query(new ZodPipe(loadMarketQuerySchema)) q: LoadMarketQuery) {
    return this.loads.market(u.sub, q);
  }

  /** Return-load map layer: loads along the way back. */
  @Get('return')
  returnLoads(@CurrentUser() u: AuthUser, @Query(new ZodPipe(returnLoadsQuerySchema)) q: ReturnLoadsQuery) {
    return this.loads.returnLoads(u.sub, q);
  }

  @Get('saved')
  saved(@CurrentUser() u: AuthUser) {
    return this.loads.saved(u.sub);
  }

  @Get('quoted')
  quoted(@CurrentUser() u: AuthUser) {
    return this.loads.myQuotes(u.sub);
  }

  @Get('requests')
  requests(@CurrentUser() u: AuthUser) {
    return this.loads.requests(u.sub);
  }

  @Get(':id')
  detail(@CurrentUser() u: AuthUser, @Param('id', Id) id: string) {
    return this.loads.driverDetail(u.sub, id);
  }

  /** Accept the supplier's price. If the supplier requested this truck directly, this books the load. */
  @Post(':id/accept')
  @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(acceptLoadSchema)) body: { vehicleId?: string }) {
    return this.loads.quote(u.sub, id, { amountRupees: 0, message: undefined, vehicleId: body.vehicleId, accept: true });
  }

  @Post(':id/quote')
  @HttpCode(200)
  quote(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(quoteSchema)) body: QuoteInput) {
    return this.loads.quote(u.sub, id, body);
  }

  @Delete(':id/quote')
  withdraw(@CurrentUser() u: AuthUser, @Param('id', Id) id: string) {
    return this.loads.withdrawQuote(u.sub, id);
  }

  @Post(':id/reject')
  @HttpCode(204)
  reject(@CurrentUser() u: AuthUser, @Param('id', Id) id: string) {
    return this.loads.reject(u.sub, id);
  }

  @Delete(':id/reject')
  @HttpCode(204)
  undoReject(@CurrentUser() u: AuthUser, @Param('id', Id) id: string) {
    return this.loads.undoReject(u.sub, id);
  }

  @Put(':id/save')
  saveLoad(@CurrentUser() u: AuthUser, @Param('id', Id) id: string) {
    return this.loads.save(u.sub, id, true);
  }

  @Delete(':id/save')
  unsave(@CurrentUser() u: AuthUser, @Param('id', Id) id: string) {
    return this.loads.save(u.sub, id, false);
  }

  @Get(':id/contact')
  contact(@CurrentUser() u: AuthUser, @Param('id', Id) id: string) {
    return this.loads.contact(u.sub, id);
  }
}

@Controller()
export class BookingsController {
  constructor(private readonly loads: LoadsService) {}

  /** Supplier: booking history. Driver: trips. */
  @Get('me/bookings')
  @Roles('SUPPLIER', 'DRIVER')
  mine(@CurrentUser() u: AuthUser, @Query(new ZodPipe(myBookingsQuerySchema)) q: MyBookingsQuery) {
    return this.loads.myBookings(u.sub, q);
  }

  @Patch('bookings/:id/status')
  @Roles('SUPPLIER', 'DRIVER')
  status(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(bookingStatusUpdateSchema)) body: BookingStatusUpdateInput) {
    return this.loads.updateBooking(u.sub, id, body.status, body.confirmAway);
  }
}

@Module({ imports: [TrackingModule], controllers: [SupplierLoadsController, DriverLoadsController, BookingsController], providers: [LoadsService], exports: [LoadsService] })
export class LoadModule {}
