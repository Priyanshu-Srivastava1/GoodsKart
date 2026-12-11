import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AvailabilityModule } from '../availability/availability.module';
import { LoadModule } from '../loads/loads.module';
import { HomeService } from './home.service';
import { MeController } from './me.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuthModule, LoadModule, AvailabilityModule],
  controllers: [MeController],
  providers: [UsersService, HomeService],
  exports: [UsersService],
})
export class UsersModule {}
