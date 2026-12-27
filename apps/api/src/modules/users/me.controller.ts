import { Body, Controller, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import {
  changePasswordSchema,
  driverStatusSchema,
  firebaseTokenSchema,
  selectRoleSchema,
  updateMeSchema,
  type ChangePasswordInput,
  type SelectRoleInput,
  type UpdateMeInput,
} from '@goodskart/validation';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { AuthService } from '../auth/auth.service';
import { clientInfo } from '../auth/auth.controller';
import { HomeService } from './home.service';
import { UsersService } from './users.service';

@Controller('me')
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly home: HomeService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  get(@CurrentUser() u: AuthUser) {
    return this.users.me(u.sub);
  }

  @Patch()
  update(@CurrentUser() u: AuthUser, @Body(new ZodPipe(updateMeSchema)) body: UpdateMeInput) {
    return this.users.update(u.sub, body);
  }

  /** Set or change the password. Every other device is signed out. */
  @Post('password')
  @HttpCode(204)
  changePassword(@CurrentUser() u: AuthUser, @Body(new ZodPipe(changePasswordSchema)) body: ChangePasswordInput) {
    return this.auth.changePassword(u, body);
  }

  /** Let this Google account open the signed-in user's account from now on. */
  @Post('google')
  @HttpCode(200)
  async connectGoogle(@CurrentUser() u: AuthUser, @Body(new ZodPipe(firebaseTokenSchema)) body: { idToken: string }) {
    await this.auth.connectGoogle(u, body.idToken);
    return this.users.me(u.sub);
  }

  /** Grant SUPPLIER or DRIVER, then return new tokens that carry the role. */
  @Post('role')
  async selectRole(@CurrentUser() u: AuthUser, @Body(new ZodPipe(selectRoleSchema)) body: SelectRoleInput, @Req() req: Request) {
    const user = await this.users.grantAppRole(u.sub, body.role);
    return this.auth.session(user, clientInfo(req), u.sid);
  }

  @Roles('SUPPLIER')
  @Get('supplier/home')
  supplierHome(@CurrentUser() u: AuthUser) {
    return this.home.supplier(u.sub);
  }

  @Roles('DRIVER')
  @Get('driver/home')
  driverHome(@CurrentUser() u: AuthUser) {
    return this.home.driver(u.sub);
  }

  @Roles('DRIVER')
  @Patch('driver/status')
  setOnline(@CurrentUser() u: AuthUser, @Body(new ZodPipe(driverStatusSchema)) body: { isOnline: boolean }) {
    return this.home.setOnline(u.sub, body.isOnline);
  }
}
