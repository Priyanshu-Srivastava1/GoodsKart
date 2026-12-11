import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { availabilitySchema, preferredRouteSchema, type AvailabilityInput, type PreferredRouteInput } from '@goodskart/validation';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { AvailabilityService } from './availability.service';
import { TrackingModule } from '../tracking/tracking.module';

@Controller('me')
@Roles('DRIVER')
export class AvailabilityController {
  constructor(private readonly svc: AvailabilityService) {}

  @Get('availability')
  get(@CurrentUser() u: AuthUser) {
    return this.svc.get(u.sub);
  }

  @Put('availability')
  update(@CurrentUser() u: AuthUser, @Body(new ZodPipe(availabilitySchema)) body: AvailabilityInput) {
    return this.svc.update(u.sub, body);
  }

  @Get('routes')
  routes(@CurrentUser() u: AuthUser) {
    return this.svc.routes(u.sub);
  }

  @Post('routes')
  addRoute(@CurrentUser() u: AuthUser, @Body(new ZodPipe(preferredRouteSchema)) body: PreferredRouteInput) {
    return this.svc.addRoute(u.sub, body);
  }

  @Delete('routes/:id')
  @HttpCode(204)
  removeRoute(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.removeRoute(u.sub, id);
  }

  @Get('driver/earnings')
  earnings(@CurrentUser() u: AuthUser) {
    return this.svc.earnings(u.sub);
  }
}

@Module({ imports: [TrackingModule], controllers: [AvailabilityController], providers: [AvailabilityService], exports: [AvailabilityService] })
export class AvailabilityModule {}
