/**
 * The API error table. Every failure the client can see is an ApiError with a code from this list; anything else that
 * reaches the top of a request becomes INTERNAL with a fixed message (no exception text, no SQL, no stack, no path).
 */
export type ErrorCode =
  | 'INVALID_INPUT' | 'SCOPE_MISMATCH' | 'CURSOR_SCOPE_MISMATCH'
  | 'UNSUPPORTED_POOL' | 'NOT_FOUND' | 'METHOD_NOT_ALLOWED' | 'STALE_CURSOR'
  | 'URI_TOO_LONG' | 'HEADERS_TOO_LARGE' | 'RATE_LIMITED'
  | 'NOT_READY' | 'RESYNC_REQUIRED' | 'INDEX_INCOMPLETE' | 'INTERNAL';

const STATUS: Record<ErrorCode, number> = {
  INVALID_INPUT: 400, SCOPE_MISMATCH: 400, CURSOR_SCOPE_MISMATCH: 400,
  UNSUPPORTED_POOL: 404, NOT_FOUND: 404, METHOD_NOT_ALLOWED: 405, STALE_CURSOR: 409,
  URI_TOO_LONG: 414, HEADERS_TOO_LARGE: 431, RATE_LIMITED: 429,
  NOT_READY: 503, RESYNC_REQUIRED: 503, INDEX_INCOMPLETE: 503, INTERNAL: 500,
};
/** retrying the same request later can succeed without the client changing anything */
const RETRYABLE: ReadonlySet<ErrorCode> = new Set(['RATE_LIMITED', 'NOT_READY', 'RESYNC_REQUIRED', 'INDEX_INCOMPLETE']);

export type ErrorDetails = { field?: string; reason?: string };
export const httpStatus = (code: ErrorCode): number => STATUS[code];

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly details: ErrorDetails | undefined;
  readonly retryAfterSec: number | undefined;
  constructor(code: ErrorCode, message: string, details?: ErrorDetails, retryAfterSec?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
    this.retryAfterSec = retryAfterSec;
  }
  get retryable(): boolean {
    return RETRYABLE.has(this.code);
  }
}

export type Meta = Record<string, unknown>;
export type ErrorBody = { error: { code: ErrorCode; message: string; requestId: string; retryable: boolean; details?: ErrorDetails }; meta: Meta };

export function errorBody(e: ApiError, requestId: string, meta: Meta): ErrorBody {
  const error: ErrorBody['error'] = { code: e.code, message: e.message, requestId, retryable: e.retryable };
  if (e.details !== undefined) error.details = e.details;
  return { error, meta };
}
export const internalBody = (requestId: string, meta: Meta): ErrorBody => ({ error: { code: 'INTERNAL', message: 'internal error', requestId, retryable: false }, meta });
