import { Controller, Get, HttpCode, Module, Post } from '@nestjs/common';
import type { AppNotification } from '@goodskart/shared-types';
import { CurrentUser, type AuthUser } from '../../common/auth';
import { PrismaService } from '../../prisma/prisma.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() u: AuthUser): Promise<AppNotification[]> {
    const rows = await this.prisma.notification.findMany({ where: { userId: u.sub }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, read: n.read, createdAt: n.createdAt.toISOString() }));
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentUser() u: AuthUser) {
    await this.prisma.notification.updateMany({ where: { userId: u.sub, read: false }, data: { read: true } });
  }
}

@Module({ controllers: [NotificationsController] })
export class NotificationsModule {}
