import { BadRequestException } from '@nestjs/common';

export interface CursorPayload {
  createdAt: string;
  id: string;
}

function decodeBase64Url(cursor: string): Buffer {
  try {
    return Buffer.from(cursor, 'base64url');
  } catch {
    const normalized = cursor.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return Buffer.from(padded, 'base64');
  }
}

function isCursorPayload(value: unknown): value is CursorPayload {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.createdAt !== 'string' || candidate.createdAt.length === 0) {
    return false;
  }
  if (typeof candidate.id !== 'string' || candidate.id.length === 0) {
    return false;
  }
  return !Number.isNaN(Date.parse(candidate.createdAt));
}

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

export function decodeCursor(cursor: string): CursorPayload {
  let payload: unknown;
  try {
    payload = JSON.parse(decodeBase64Url(cursor).toString('utf8'));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
  if (!isCursorPayload(payload)) {
    throw new BadRequestException('Invalid cursor');
  }
  return payload;
}