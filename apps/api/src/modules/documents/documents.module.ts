import {
  BadRequestException,
  ConflictException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { DocumentRecord } from '@goodskart/shared-types';
import { documentUploadSchema, type DocumentUploadInput } from '@goodskart/validation';
import { config } from '../../config/config';
import { CurrentUser, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { PrismaService } from '../../prisma/prisma.service';
import { toDocument } from '../users/mappers';
import { StorageService } from './storage.service';
import { logVerification } from '../verification/verification-log';

/** Allowed types, checked by magic bytes as well as the declared MIME type. */
const ALLOWED: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/webp': { ext: 'webp', magic: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
  'application/pdf': { ext: 'pdf', magic: (b) => b.subarray(0, 5).toString() === '%PDF-' },
};
const MAX_DOCS_PER_USER = 50;

interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(userId: string): Promise<DocumentRecord[]> {
    const rows = await this.prisma.document.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
    return rows.map(toDocument);
  }

  async upload(userId: string, input: DocumentUploadInput, file: UploadedFileLike | undefined): Promise<DocumentRecord> {
    if (!file) throw new BadRequestException('Attach a photo or PDF of the document');
    const kind = ALLOWED[file.mimetype];
    if (!kind || !kind.magic(file.buffer)) throw new BadRequestException('Upload a JPG, PNG, WebP or PDF file');
    if ((await this.prisma.document.count({ where: { userId } })) >= MAX_DOCS_PER_USER) {
      throw new BadRequestException('Too many documents. Delete old ones first.');
    }
    if (input.type === 'VEHICLE_RC' && !input.vehicleId) {
      throw new BadRequestException({ message: 'Choose which truck this RC belongs to (Profile → My truck).', code: 'RC_NEEDS_VEHICLE' });
    }
    const vehicle = input.vehicleId ? await this.prisma.vehicle.findFirst({ where: { id: input.vehicleId, driver: { userId } } }) : null;
    if (input.vehicleId && !vehicle) throw new ForbiddenException('That vehicle is not yours');
    const storageKey = `${userId}/${randomUUID()}.${kind.ext}`;
    await this.storage.put(storageKey, file.buffer);
    try {
      const doc = await this.prisma.document.create({
        data: {
          userId,
          type: input.type,
          number: input.number,
          vehicleId: input.vehicleId,
          storageKey,
          fileName: file.originalname.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || `document.${kind.ext}`,
          mimeType: file.mimetype,
          sizeBytes: file.size,
        },
      });
      // RC and licence uploads go into the verification trail; a re-upload sends a rejected truck back to the queue.
      if (doc.type === 'VEHICLE_RC' || doc.type === 'DRIVING_LICENCE') {
        const driver = doc.type === 'DRIVING_LICENCE' ? await this.prisma.driverProfile.findUnique({ where: { userId } }) : null;
        await logVerification(this.prisma, {
          userId,
          kind: doc.type,
          action: 'DOCUMENT_UPLOADED',
          subject: vehicle?.registrationNumber ?? driver?.licenseNumber ?? input.number ?? '',
          vehicleId: vehicle?.id ?? null,
          documentId: doc.id,
          detail: doc.mimeType,
        });
        if (vehicle?.status === 'REJECTED') await this.prisma.vehicle.update({ where: { id: vehicle.id }, data: { status: 'PENDING' } });
      }
      return toDocument(doc);
    } catch (e) {
      await this.storage.remove(storageKey);
      throw e;
    }
  }

  async remove(userId: string, id: string) {
    const doc = await this.prisma.document.findFirst({ where: { id, userId } });
    if (!doc) throw new NotFoundException('Document not found');
    if (doc.status === 'APPROVED') throw new ConflictException('Approved documents can’t be deleted. Contact support to replace one.');
    await this.prisma.document.delete({ where: { id } });
    await this.storage.remove(doc.storageKey);
  }

  /** Owner or an admin can read the file. */
  async file(user: AuthUser, id: string) {
    const doc = await this.prisma.document.findUnique({ where: { id } });
    if (!doc || (doc.userId !== user.sub && !user.roles.includes('ADMIN'))) throw new NotFoundException('Document not found');
    return doc;
  }
}

@Controller()
export class DocumentsController {
  constructor(
    private readonly docs: DocumentsService,
    private readonly storage: StorageService,
  ) {}

  @Get('me/documents')
  list(@CurrentUser() u: AuthUser) {
    return this.docs.list(u.sub);
  }

  /** multipart/form-data: file + type (+ number, vehicleId). */
  @Post('me/documents')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: config.uploads.maxBytes, files: 1 } }))
  upload(
    @CurrentUser() u: AuthUser,
    @Body(new ZodPipe(documentUploadSchema)) body: DocumentUploadInput,
    @UploadedFile() file: UploadedFileLike | undefined,
  ) {
    return this.docs.upload(u.sub, body, file);
  }

  @Delete('me/documents/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.docs.remove(u.sub, id);
  }

  @Get('documents/:id/file')
  async file(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const doc = await this.docs.file(u, id);
    const stream = await this.storage.stream(doc.storageKey);
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': `inline; filename="${doc.fileName}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(stream);
  }
}

@Module({ controllers: [DocumentsController], providers: [DocumentsService] })
export class DocumentsModule {}
