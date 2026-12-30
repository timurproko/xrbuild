export interface ApiErrorData {
  error?: string;
  details?: Record<string, unknown>;
  fields?: Array<{ field: string; message: string }>;
  [key: string]: unknown;
}

export declare class ApiError extends Error {
  readonly status: number;
  readonly data: ApiErrorData;
  constructor(status: number, data: ApiErrorData);
}
