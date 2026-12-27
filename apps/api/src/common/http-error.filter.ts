import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { ApiErrorBody } from '@goodskart/shared-types';
import { Prisma } from '../generated/prisma/client';

const uniqueFieldMessages: Record<string, string> = {
  phone: 'This mobile number is already registered',
  email: 'This email is already in use',
  gstin: 'This GSTIN is already registered to another business',
  licenseNumber: 'This licence number is already registered',
  registrationNumber: 'This vehicle is already registered',
};

/** Every error leaves the API as { statusCode, message, code, details? }, the shape the api-client expects. */
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpError');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let body: ApiErrorBody = { statusCode: 500, message: 'Something went wrong' };

    if (exception instanceof HttpException) {
      const r = exception.getResponse() as string | { message?: string | string[]; code?: string; details?: Record<string, number> };
      const message = typeof r === 'string' ? r : Array.isArray(r.message) ? r.message[0] : r.message;
      body = {
        statusCode: exception.getStatus(),
        message: message ?? exception.message,
        code: typeof r === 'string' ? undefined : r.code,
        ...(typeof r !== 'string' && r.details ? { details: r.details } : {}),
      };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2002') {
      const target = JSON.stringify(exception.meta ?? {});
      const field = Object.keys(uniqueFieldMessages).find((f) => target.includes(f));
      body = { statusCode: 409, message: field ? uniqueFieldMessages[field]! : 'This record already exists', code: 'CONFLICT' };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2025') {
      body = { statusCode: 404, message: 'Not found', code: 'NOT_FOUND' };
    } else {
      this.logger.error(exception);
    }
    res.status(body.statusCode).json(body);
  }
}
