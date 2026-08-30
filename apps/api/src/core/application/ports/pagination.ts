export const MAX_LIMIT = 100;

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface CursorParams {
  tenantId: string;
  limit: number;
  cursor?: string | null;
}
