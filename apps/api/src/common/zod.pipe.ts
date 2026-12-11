import { BadRequestException, PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

/** Validates request bodies/queries with the shared @goodskart/validation schemas. */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}
  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const issue = result.error.issues[0];
      throw new BadRequestException({
        message: issue?.message ?? 'Invalid request',
        code: 'VALIDATION',
        field: issue?.path.join('.'),
      });
    }
    return result.data;
  }
}
