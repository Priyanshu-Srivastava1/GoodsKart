import type { ApiErrorBody } from '@goodskart/shared-types';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: Record<string, number>;
  constructor(status: number, message: string, code?: string, details?: Record<string, number>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
  /** True when the server could not be reached at all (offline, wrong URL, CORS). */
  get isNetworkError(): boolean {
    return this.status === 0;
  }
  /**
   * The server looked at the request and refused it (bad or expired sign-in, suspended, deleted). False for "no network",
   * timeouts, 429 and 5xx: those say nothing about the sign-in, so they must never sign anyone out.
   */
  get isRefusal(): boolean {
    return this.status === 400 || this.status === 401 || this.status === 403 || (this.status === 404 && this.code === 'NOT_FOUND');
  }
}

export interface ApiClientConfig {
  /** e.g. http://localhost:4000/api/v1 */
  baseUrl: string;
  /** Returns the current bearer token, or null when signed out. */
  getToken?: () => string | null | Promise<string | null>;
  /**
   * Called once when a request gets 401 with a token attached. Should exchange the refresh token
   * for a new pair and resolve true, or resolve false when the sign-in is really over (the request then fails and
   * onUnauthorized fires). Throw when it could not find out (no network, server down): the request fails with that
   * error and the user stays signed in.
   * Concurrent 401s share one refresh.
   */
  refreshSession?: () => Promise<boolean>;
  /** Called when the session can't be refreshed, so the app can sign the user out. */
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

type Query = Record<string, string | number | boolean | undefined | null>;

export class HttpClient {
  constructor(private readonly config: ApiClientConfig) {}

  get<T>(path: string, query?: Query) {
    return this.request<T>('GET', path, undefined, query);
  }
  post<T>(path: string, body?: unknown, timeoutMs?: number) {
    return this.request<T>('POST', path, body, undefined, false, timeoutMs);
  }
  patch<T>(path: string, body?: unknown) {
    return this.request<T>('PATCH', path, body);
  }
  put<T>(path: string, body?: unknown) {
    return this.request<T>('PUT', path, body);
  }
  delete<T>(path: string) {
    return this.request<T>('DELETE', path);
  }
  /** multipart/form-data upload (the runtime sets the boundary header). */
  postForm<T>(path: string, form: FormData) {
    return this.request<T>('POST', path, form);
  }
  putForm<T>(path: string, form: FormData) {
    return this.request<T>('PUT', path, form);
  }
  /** Base URL without a trailing slash. */
  get baseUrl() {
    return this.config.baseUrl.replace(/\/$/, '');
  }

  private refreshing: Promise<boolean> | null = null;

  private async request<T>(method: string, path: string, body?: unknown, query?: Query, retried = false, timeoutMs = this.config.timeoutMs ?? 15_000): Promise<T> {
    const url = new URL(this.config.baseUrl.replace(/\/$/, '') + path);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
      }
    }
    const token = await this.config.getToken?.();
    const headers: Record<string, string> = { Accept: 'application/json' };
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const doFetch = this.config.fetchImpl ?? fetch;

    let res: Response;
    try {
      res = await doFetch(url.toString(), {
        method,
        headers,
        body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      throw new ApiError(0, 'Could not reach the server. Check your connection and try again.', 'NETWORK');
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 401 && token && !path.startsWith('/auth/')) {
      if (!retried && this.config.refreshSession) {
        this.refreshing ??= this.config.refreshSession().finally(() => {
          this.refreshing = null;
        });
        if (await this.refreshing) return this.request<T>(method, path, body, query, true, timeoutMs);
      }
      this.config.onUnauthorized?.();
    }
    if (res.status === 204) return undefined as T;

    const text = await res.text();
    const data = text ? safeJson(text) : undefined;
    if (!res.ok) {
      const err = (data ?? {}) as Partial<ApiErrorBody> & { message?: string | string[] };
      const message = Array.isArray(err.message) ? err.message[0] : err.message;
      throw new ApiError(res.status, message ?? `Request failed (${res.status})`, err.code, err.details);
    }
    return data as T;
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
