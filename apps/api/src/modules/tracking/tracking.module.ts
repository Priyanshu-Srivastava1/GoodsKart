import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { TrackInfo } from '@goodskart/shared-types';
import { bookingLocationSchema, tripActionSchema, type BookingLocationInput, type TripActionInput } from '@goodskart/validation';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { TrackingGateway } from './tracking.gateway';
import { TrackingService } from './tracking.service';

const Id = new ParseUUIDPipe();

@Controller('bookings')
export class TripsController {
  constructor(private readonly tracking: TrackingService) {}

  /** Supplier or driver: trip, route, truck position (while live) and ETA. Live updates come over Socket.IO. */
  @Get(':id/track')
  @Roles('SUPPLIER', 'DRIVER')
  track(@CurrentUser() u: AuthUser, @Param('id', Id) id: string): Promise<TrackInfo> {
    return this.tracking.track(u.sub, id);
  }

  /** Driver: START → LOADED → START_DELIVERY → COMPLETE. LOADED and COMPLETE need confirmAway when the truck is not at the stop. */
  @Post(':id/trip')
  @Roles('DRIVER')
  act(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(tripActionSchema)) body: TripActionInput): Promise<TrackInfo> {
    return this.tracking.act(u.sub, id, body.action, body.confirmAway);
  }

  /** Driver: one GPS fix over HTTP (background task, or when the socket is down). */
  @Post(':id/location')
  @Roles('DRIVER')
  async location(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(bookingLocationSchema)) body: BookingLocationInput) {
    const r = await this.tracking.recordLocation(u.sub, id, body);
    return { ok: true, stored: !('stale' in r) };
  }
}

@Module({ controllers: [TripsController], providers: [TrackingService, TrackingGateway], exports: [TrackingService] })
export class TrackingModule {}
