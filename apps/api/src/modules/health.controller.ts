import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../common/auth';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Is the process running? No database query: Render asks every few seconds, which would keep the free database awake all month. */
  @Public()
  @Get('live')
  live() {
    return { status: 'ok' as const };
  }

  @Public()
  @Get()
  async get() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({ message: 'Database is not reachable', code: 'DB_DOWN' });
    }
    return { status: 'ok' as const, database: 'up' as const, uptimeSeconds: Math.round(process.uptime()), version: (process.env.RENDER_GIT_COMMIT ?? 'local').slice(0, 7) };
  }
}
