import { Controller, Get, Global, Module, NotFoundException, Param, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../../common/auth';
import { MIME_BY_EXT, verifyMedia } from '../../common/media';
import { StorageService } from '../documents/storage.service';

/** Serves truck and goods photos through signed, expiring URLs (see common/media.ts). KYC documents never go through here. */
@Controller('media')
export class MediaController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @Get(':key')
  async file(@Param('key') key: string, @Query('e') e: string, @Query('s') s: string, @Res({ passthrough: true }) res: Response) {
    if (!/^(vehicles|loads)\//.test(key) || !verifyMedia(key, e ?? '', s ?? '')) throw new NotFoundException('Not found');
    const stream = await this.storage.stream(key);
    stream.on('error', () => undefined);
    const ext = key.split('.').pop() ?? '';
    res.setHeader('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(stream);
  }
}

@Global()
@Module({ controllers: [MediaController], providers: [StorageService], exports: [StorageService] })
export class MediaModule {}
