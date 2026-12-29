import './env';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { HttpErrorFilter } from './common/http-error.filter';
import { config } from './config/config';
import { keepAwake } from './keep-awake';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true }); // raw body: Razorpay webhook signatures
  // Dev: allow any origin (admin on localhost/127.0.0.1, Expo web, LAN IPs). Production: only CORS_ORIGINS + WEBSITE_URL.
  app.enableCors({ origin: config.isProd ? config.corsOrigins : true, credentials: true });
  app.set('trust proxy', 1);
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new HttpErrorFilter());
  app.enableShutdownHooks();
  // No host argument: Node binds dual-stack, so both localhost -> ::1 (Windows/macOS) and 127.0.0.1 work.
  await app.listen(config.port);
  Logger.log(`Apna Vahaan API on http://localhost:${config.port}/api/v1`, 'Bootstrap');
  keepAwake();
}
void bootstrap();
