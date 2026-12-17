export type ApiErrorBody = {
  error: { code: string; message: string; details?: unknown; requestId?: string };
};

export type ApiList<T> = {
  data: T[];
  meta: { page: number; pageSize: number; total: number };
};

export type ApiOne<T> = { data: T };
