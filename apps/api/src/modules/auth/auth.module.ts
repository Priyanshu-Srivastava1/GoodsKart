import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { smsSenderProvider } from './sms/sms.sender';
import { TokenService } from './token.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, OtpService, TokenService, smsSenderProvider],
  exports: [AuthService, TokenService],
})
export class AuthModule {}
