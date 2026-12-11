import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AccessGuard } from './common/auth';
import { config } from './config/config';
import { PrismaModule } from './prisma/prisma.service';
import { HealthController } from './modules/health.controller';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { VehiclesModule } from './modules/vehicles/vehicles.module';
import { AddressesModule } from './modules/addresses/addresses.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AdminModule } from './modules/admin/admin.module';
import { MediaModule } from './modules/media/media.module';
import { LoadModule } from './modules/loads/loads.module';
import { VehicleSearchModule } from './modules/vehicle-search/vehicle-search.module';
import { AvailabilityModule } from './modules/availability/availability.module';
import { VerificationModule } from './modules/verification/verification.module';
import { MapsModule } from './modules/maps/maps.service';
import { TrackingModule } from './modules/tracking/tracking.module';
import { PaymentsModule } from './modules/payments/payments.module';

@Module({
  imports: [
    JwtModule.register({ global: true, secret: config.jwt.accessSecret }),
    PrismaModule,
    MediaModule,
    MapsModule,
    AuthModule,
    UsersModule,
    ProfilesModule,
    VehiclesModule,
    AddressesModule,
    DocumentsModule,
    NotificationsModule,
    LoadModule,
    VehicleSearchModule,
    AvailabilityModule,
    VerificationModule,
    TrackingModule,
    PaymentsModule,
    AdminModule,
  ],
  controllers: [HealthController],
  // Every route requires a valid access token unless marked @Public(); @Roles() adds role checks.
  providers: [{ provide: APP_GUARD, useClass: AccessGuard }],
})
export class AppModule {}
