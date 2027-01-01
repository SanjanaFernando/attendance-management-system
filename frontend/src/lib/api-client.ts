import type { ApiErrorCode } from './types';

/** A failed API call: either the API's error envelope, or a client-side NETWORK_ERROR / BAD_RESPONSE. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: unknown;
  readonly requestId: string | null;
  /** From the Retry-After header on 429 responses. */
  readonly retryAfterSeconds: number | null;

  constructor(init: {
    status: number;
    code: ApiErrorCode;
    message: string;
    details?: unknown;
    requestId?: string | null;
    retryAfterSeconds?: number | null;
    cause?: unknown;
  }) {
    super(init.message, { cause: init.cause });
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.requestId = init.requestId ?? null;
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
  }
}

export const isApiError = (err: unknown): err is ApiError => err instanceof ApiError;

export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  body?: unknown;
  /** Undefined, null and empty-string values are left out. */
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
}

/** The API's success envelope (API spec §2.2). `meta` is present on list endpoints. */
export interface ApiSuccess<T, M = undefined> {
  data: T;
  meta: M;
}

export interface ApiClientOptions {
  /** e.g. http://localhost:4000/api/v1 */
  baseUrl: string;
  /** Current access token, read on every request. */
  getToken: () => string | null;
  /**
   * Called when a request that carried a token gets 401: the session is no longer valid (expired,
   * revoked by a password change, or the user was deactivated). Not called for a failed login.
   */
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
}

export type ApiClient = ReturnType<typeof createApiClient>;

function buildUrl(baseUrl: string, path: string, query?: Record<string, QueryValue>): string {
  const url = `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.append(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

/** 401 codes that reject the input, not the session: the token is still valid, so stay signed in. */
const SESSION_PRESERVING_401: ReadonlySet<ApiErrorCode> = new Set(['INVALID_CURRENT_PASSWORD']);

interface ErrorEnvelope {
  error: { code: ApiErrorCode; message: string; details?: unknown; requestId?: string };
}

const isErrorEnvelope = (body: unknown): body is ErrorEnvelope =>
  typeof body === 'object' &&
  body !== null &&
  'error' in body &&
  typeof (body as ErrorEnvelope).error?.code === 'string';

/**
 * Typed fetch wrapper for the LessTaxi API (architecture §5.1).
 * Adds the bearer token, sends and parses JSON, and turns every failure into an ApiError,
 * so UI code handles one error type with a stable `code`.
 */
export function createApiClient(options: ApiClientOptions) {
  const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

  /** Sends the request. Resolves with a successful (2xx) response; every failure throws ApiError. */
  async function send(
    method: Method,
    path: string,
    { body, query, signal }: RequestOptions,
    accept: string,
  ): Promise<Response> {
    const token = options.getToken();
    const headers: Record<string, string> = { Accept: accept };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let response: Response;
    try {
      response = await fetchImpl(buildUrl(options.baseUrl, path, query), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw new ApiError({
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Cannot reach the server. Check your connection and try again.',
        cause: err,
      });
    }
    if (response.ok) return response;

    const requestId = response.headers.get('x-request-id');
    let payload: unknown;
    try {
      payload = await response.json();
    } catch (err) {
      throw new ApiError({
        status: response.status,
        code: 'BAD_RESPONSE',
        message: 'The server sent an unexpected response.',
        requestId,
        cause: err,
      });
    }

    const keepsSession = isErrorEnvelope(payload) && SESSION_PRESERVING_401.has(payload.error.code);
    if (response.status === 401 && token && !keepsSession) options.onUnauthorized?.();
    if (isErrorEnvelope(payload)) {
      const retryAfter = Number(response.headers.get('retry-after'));
      throw new ApiError({
        status: response.status,
        code: payload.error.code,
        message: payload.error.message,
        details: payload.error.details,
        requestId: payload.error.requestId ?? requestId,
        retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
      });
    }
    throw new ApiError({
      status: response.status,
      code: 'BAD_RESPONSE',
      message: 'The server sent an unexpected response.',
      requestId,
    });
  }

  async function request<T, M = undefined>(
    method: Method,
    path: string,
    opts: RequestOptions = {},
  ): Promise<ApiSuccess<T, M>> {
    const response = await send(method, path, opts, 'application/json');
    if (response.status === 204) {
      return { data: undefined as T, meta: undefined as M };
    }
    try {
      return (await response.json()) as ApiSuccess<T, M>;
    } catch (err) {
      throw new ApiError({
        status: response.status,
        code: 'BAD_RESPONSE',
        message: 'The server sent an unexpected response.',
        requestId: response.headers.get('x-request-id'),
        cause: err,
      });
    }
  }

  /**
   * GET a file (e.g. a CSV export). Uses the same token and error handling as JSON calls; errors still
   * arrive as the JSON error envelope. `filename` comes from Content-Disposition when present.
   */
  async function download(
    path: string,
    { accept, ...opts }: Omit<RequestOptions, 'body'> & { accept: string },
  ): Promise<{ blob: Blob; filename: string | null }> {
    const response = await send('GET', path, opts, accept);
    const disposition = response.headers.get('content-disposition') ?? '';
    const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? null;
    return { blob: await response.blob(), filename };
  }

  return {
    request,
    download,
    get: <T, M = undefined>(path: string, opts?: Omit<RequestOptions, 'body'>) =>
      request<T, M>('GET', path, opts),
    post: <T, M = undefined>(path: string, opts?: RequestOptions) =>
      request<T, M>('POST', path, opts),
    patch: <T, M = undefined>(path: string, opts?: RequestOptions) =>
      request<T, M>('PATCH', path, opts),
  };
}
