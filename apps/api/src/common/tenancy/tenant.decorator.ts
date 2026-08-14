import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export const TENANT_HEADER = 'x-tenant-id';

export const TenantId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const header = request.headers[TENANT_HEADER];
    return Array.isArray(header) ? header[0] : header;
  },
);
