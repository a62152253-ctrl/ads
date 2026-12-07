import type {
  ApiErrorPayload,
  AuthResponse,
  AuthSessionInfo,
  HealthStatus,
  LoginPayload,
  RegisterPayload,
  UpdateProfilePayload,
  User,
} from '../types/auth';

const TOKEN_STORAGE_KEY = 'auth_access_token';
const LAST_EMAIL_STORAGE_KEY = 'auth_last_email';
const GUEST_MODE_STORAGE_KEY = 'excalicanvas_guest_mode';
const DEFAULT_REQUEST_TIMEOUT_MS = 15000;
const unauthorizedListeners = new Set<() => void>();
const inflightGetRequests = new Map<string, Promise<unknown>>();

export interface TokenClaimsMetadata {
  sub?: string;
  email?: string;
  exp?: number;
  iat?: number;
}

export function decodeTokenMetadata(token: string | null | undefined): TokenClaimsMetadata | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=');
    const jsonStr =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === 'object' ? (parsed as TokenClaimsMetadata) : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string | null | undefined, leewaySeconds = 15): boolean {
  const claims = decodeTokenMetadata(token);
  if (!claims || typeof claims.exp !== 'number') return false;
  return Date.now() / 1000 >= claims.exp - leewaySeconds;
}

export function subscribeUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  for (const listener of unauthorizedListeners) {
    listener();
  }
}

interface WindowWithApiConfig extends Window {
  __API_BASE_URL__?: string;
}

function getApiBaseUrl(): string {
  const configured =
    typeof window !== 'undefined'
      ? (window as WindowWithApiConfig).__API_BASE_URL__
      : undefined;
  const value = configured?.trim() || '/api';
  return value.endsWith('/') ? value.slice(0, -1) : value;
}

export const API_BASE_URL = getApiBaseUrl();

export class AuthApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly fieldErrors?: Record<string, string>;
  public readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    status: number,
    code?: string,
    fieldErrors?: Record<string, string>,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function normalizeFieldErrors(
  rawErrors?: Record<string, string | string[]>,
): Record<string, string> | undefined {
  if (!rawErrors) return undefined;

  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawErrors)) {
    const firstMessage = Array.isArray(value) ? value[0] : value;
    if (firstMessage) {
      normalized[key] = firstMessage;
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

async function parseErrorResponse(response: Response): Promise<AuthApiError> {
  let payload: ApiErrorPayload | null = null;

  try {
    payload = (await response.json()) as ApiErrorPayload;
  } catch {
    payload = null;
  }

  const fieldErrors = normalizeFieldErrors(payload?.errors);
  const fallbackMessage =
    response.status === 401
      ? 'Nieprawidłowy adres e-mail lub hasło.'
      : response.status === 409
        ? 'Konto z takim adresem e-mail już istnieje.'
        : `Błąd serwera (${response.status}). Spróbuj ponownie.`;

  return new AuthApiError(
    payload?.message || fallbackMessage,
    response.status,
    payload?.code,
    fieldErrors,
    typeof payload?.retryAfterSeconds === 'number'
      ? payload.retryAfterSeconds
      : undefined,
  );
}

export async function requestJson<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const dedupeKey =
    method === 'GET' && !options.signal
      ? `${API_BASE_URL}${path}::${new Headers(options.headers).get('Authorization') ?? ''}`
      : null;

  if (dedupeKey && inflightGetRequests.has(dedupeKey)) {
    return inflightGetRequests.get(dedupeKey) as Promise<T>;
  }

  const executeAttempt = async (): Promise<T> => {
    const url = `${API_BASE_URL}${path}`;
    const headers = new Headers(options.headers);

    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const controller = new AbortController();
    let timedOut = false;
    const externalSignal = options.signal;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timeoutId =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, DEFAULT_REQUEST_TIMEOUT_MS)
        : null;

    let response: Response;
    try {
      response = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError' && !timedOut) {
        throw error;
      }
      if (timedOut) {
        throw new AuthApiError(
          'Przekroczono limit czasu połączenia z serwerem. Spróbuj ponownie.',
          408,
          'REQUEST_TIMEOUT',
        );
      }
      throw new AuthApiError(
        `Nie udało się połączyć z backendem PHP (${url}). Uruchom serwer PHP i spróbuj ponownie.`,
        0,
        'NETWORK_ERROR',
      );
    } finally {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }

    if (!response.ok) {
      const parsedError = await parseErrorResponse(response);
      if (
        response.status === 401 &&
        path !== '/auth/login' &&
        path !== '/auth/register' &&
        path !== '/auth/profile' &&
        path !== '/auth/account'
      ) {
        tokenStorage.clearToken();
        notifyUnauthorized();
      }
      throw parsedError;
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  };

  const runWithIdempotentRetry = async (): Promise<T> => {
    const maxRetries = method === 'GET' ? 2 : 0;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await executeAttempt();
      } catch (err) {
        const transient =
          err instanceof AuthApiError &&
          (err.status === 0 || err.status === 408 || err.status >= 502);
        if (!transient || attempt === maxRetries || options.signal?.aborted) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 140 * (attempt + 1)));
      }
    }
    return executeAttempt();
  };

  if (!dedupeKey) {
    return runWithIdempotentRetry();
  }

  const pending = runWithIdempotentRetry().finally(() => {
    inflightGetRequests.delete(dedupeKey);
  });
  inflightGetRequests.set(dedupeKey, pending);
  return pending;
}

export const tokenStorage = {
  getToken(): string | null {
    try {
      return (
        localStorage.getItem(TOKEN_STORAGE_KEY) ??
        sessionStorage.getItem(TOKEN_STORAGE_KEY)
      );
    } catch {
      return null;
    }
  },

  setToken(token: string, rememberMe = true): void {
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      const targetStorage = rememberMe ? localStorage : sessionStorage;
      targetStorage.setItem(TOKEN_STORAGE_KEY, token);
    } catch {
      // Ignore storage quota / privacy mode restrictions
    }
  },

  clearToken(): void {
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  },
};

export const rememberedEmailStorage = {
  getLastEmail(): string {
    try {
      return localStorage.getItem(LAST_EMAIL_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  },
  setLastEmail(email: string): void {
    try {
      const clean = email.trim().toLowerCase();
      if (clean) localStorage.setItem(LAST_EMAIL_STORAGE_KEY, clean);
    } catch {
      // Ignore storage access errors
    }
  },
  clearLastEmail(): void {
    try {
      localStorage.removeItem(LAST_EMAIL_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  },
};

export const guestModeStorage = {
  isActive(): boolean {
    try {
      return (
        sessionStorage.getItem(GUEST_MODE_STORAGE_KEY) === '1' ||
        localStorage.getItem(GUEST_MODE_STORAGE_KEY) === '1'
      );
    } catch {
      return false;
    }
  },
  setActive(active: boolean): void {
    try {
      if (active) {
        sessionStorage.setItem(GUEST_MODE_STORAGE_KEY, '1');
        localStorage.setItem(GUEST_MODE_STORAGE_KEY, '1');
      } else {
        sessionStorage.removeItem(GUEST_MODE_STORAGE_KEY);
        localStorage.removeItem(GUEST_MODE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access errors
    }
  },
};

export const authService = {
  checkHealth(signal?: AbortSignal): Promise<HealthStatus> {
    return requestJson<HealthStatus>('/health', {
      method: 'GET',
      signal,
    });
  },

  login(payload: LoginPayload, signal?: AbortSignal): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
        rememberMe: payload.rememberMe ?? true,
      }),
      signal,
    });
  },

  register(
    payload: RegisterPayload,
    signal?: AbortSignal,
  ): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: payload.name.trim(),
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
      }),
      signal,
    });
  },

  getCurrentUser(accessToken: string, signal?: AbortSignal): Promise<User> {
    return requestJson<User>('/auth/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
    });
  },

  updateProfile(
    accessToken: string,
    payload: UpdateProfilePayload,
    signal?: AbortSignal,
  ): Promise<User> {
    return requestJson<User>('/auth/profile', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      signal,
    });
  },

  async listSessions(accessToken: string, signal?: AbortSignal): Promise<AuthSessionInfo[]> {
    const res = await requestJson<{ sessions: AuthSessionInfo[] }>('/auth/sessions', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
    });
    return res.sessions;
  },

  logoutOtherSessions(accessToken: string): Promise<{ revokedCount: number }> {
    return requestJson<{ revokedCount: number }>('/auth/logout-others', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  },

  deleteAccount(accessToken: string, currentPassword: string): Promise<void> {
    return requestJson<void>('/auth/account', {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ currentPassword }),
    });
  },

  logout(accessToken?: string): Promise<void> {
    return requestJson<void>('/auth/logout', {
      method: 'POST',
      headers: accessToken
        ? { Authorization: `Bearer ${accessToken}` }
        : undefined,
    });
  },
};
