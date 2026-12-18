import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { config } from '../../config/config';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * File storage for uploaded documents and photos (UPLOAD_STORE).
 * - disk: files under UPLOAD_DIR (default apps/api/uploads). For a laptop or a server with its own disk.
 * - database: the StoredFile table. For hosts whose disk is wiped on every restart or deploy (Render's free plan).
 * Keys are generated server-side ("<userId>/<uuid>.<ext>"), never taken from the client.
 * Swap for S3/GCS by keeping the same three methods.
 */
@Injectable()
export class StorageService {
  private readonly log = new Logger('Storage');
  private readonly root = resolve(process.cwd(), config.uploads.dir);

  constructor(private readonly prisma: PrismaService) {}

  private path(key: string) {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error('Invalid storage key');
    return p;
  }

  async put(key: string, data: Buffer) {
    if (config.uploads.store === 'database') {
      // Stop before the database itself is full: that would take the whole app down, not just uploads.
      const used = (await this.prisma.storedFile.aggregate({ _sum: { sizeBytes: true } }))._sum.sizeBytes ?? 0;
      if (used + data.length > config.uploads.dbMaxBytes) {
        this.log.error(`Upload refused: file storage is full (${Math.round(used / 1024 / 1024)} MB used). Raise UPLOAD_DB_MAX_MB or move files to object storage.`);
        throw new ServiceUnavailableException({ message: 'We can’t accept new files right now. Please contact support.', code: 'STORAGE_FULL' });
      }
      await this.prisma.storedFile.create({ data: { key, data: new Uint8Array(data), sizeBytes: data.length } });
      return;
    }
    const p = this.path(key);
    await mkdir(join(p, '..'), { recursive: true });
    await writeFile(p, data, { flag: 'wx' });
  }

  async stream(key: string): Promise<Readable> {
    if (config.uploads.store === 'database') {
      const file = await this.prisma.storedFile.findUnique({ where: { key }, select: { data: true } });
      if (!file) throw new NotFoundException('File not found');
      return Readable.from([Buffer.from(file.data)]);
    }
    const p = this.path(key);
    if (!existsSync(p)) throw new NotFoundException('File not found');
    return createReadStream(p);
  }

  async remove(key: string) {
    if (config.uploads.store === 'database') {
      await this.prisma.storedFile.deleteMany({ where: { key } });
      return;
    }
    await rm(this.path(key), { force: true });
  }
}
