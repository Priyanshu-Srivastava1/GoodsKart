import { Injectable, NotFoundException } from '@nestjs/common';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { config } from '../../config/config';

/**
 * File storage for uploaded documents. Day 2: local disk under UPLOAD_DIR (default apps/api/uploads).
 * Keys are generated server-side ("<userId>/<uuid>.<ext>"), never taken from the client.
 * Swap for S3/GCS by keeping the same three methods.
 */
@Injectable()
export class StorageService {
  private readonly root = resolve(process.cwd(), config.uploads.dir);

  private path(key: string) {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error('Invalid storage key');
    return p;
  }

  async put(key: string, data: Buffer) {
    const p = this.path(key);
    await mkdir(join(p, '..'), { recursive: true });
    await writeFile(p, data, { flag: 'wx' });
  }

  stream(key: string) {
    const p = this.path(key);
    if (!existsSync(p)) throw new NotFoundException('File not found');
    return createReadStream(p);
  }

  async remove(key: string) {
    await rm(this.path(key), { force: true });
  }
}
