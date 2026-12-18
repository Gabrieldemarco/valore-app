const API_BASE = '';
const CACHE_TTL = 30_000;

interface CacheEntry {
  data: unknown;
  timestamp: number;
}

const cache = new Map<string, CacheEntry>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (entry && Date.now() - entry.timestamp < CACHE_TTL) return entry.data as T;
  cache.delete(key);
  return null;
}

function setCache(key: string, data: unknown): void {
  cache.set(key, { data, timestamp: Date.now() });
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  role?: 'staff' | 'client' | 'superAdmin';
  cache?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function getToken(role?: 'staff' | 'client' | 'superAdmin'): string | null {
  if (role) {
    return localStorage.getItem(`${role === 'superAdmin' ? 'superAdmin' : role}Token`);
  }
  return localStorage.getItem('staffToken') || localStorage.getItem('clientToken') || localStorage.getItem('superAdminToken');
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, headers: extraHeaders = {}, role, cache: shouldCache = true } = options;
  const headers: Record<string, string> = { ...extraHeaders };
  const token = getToken(role);
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';

  const cacheKey = `${method}:${path}`;
  if (method === 'GET' && shouldCache) {
    const cached = getCached<T>(cacheKey);
    if (cached) return cached;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });

  if (res.status === 401) {
    localStorage.removeItem('staffToken');
    localStorage.removeItem('clientToken');
    localStorage.removeItem('superAdminToken');
    window.location.href = '/';
    throw new Error('Unauthorized');
  }

  const data = await res.json();
  if (!res.ok) {
    throw new ApiError(data.error || data.message || 'Request failed', res.status, data.code);
  }

  if (method === 'GET' && shouldCache) setCache(cacheKey, data);

  return data;
}

export function clearApiCache(): void {
  cache.clear();
}

export const api = {
  get: <T>(path: string, role?: 'staff' | 'client' | 'superAdmin') => request<T>(path, { role }),
  getFresh: <T>(path: string, role?: 'staff' | 'client' | 'superAdmin') => request<T>(path, { role, cache: false }),
  post: <T>(path: string, body?: unknown, role?: 'staff' | 'client' | 'superAdmin') => request<T>(path, { method: 'POST', body, role }),
  postForm: <T>(path: string, body: FormData, role?: 'staff' | 'client' | 'superAdmin') => request<T>(path, { method: 'POST', body, role, headers: {} }),
  put: <T>(path: string, body?: unknown, role?: 'staff' | 'client' | 'superAdmin') => request<T>(path, { method: 'PUT', body, role }),
  delete: <T>(path: string, role?: 'staff' | 'client' | 'superAdmin') => request<T>(path, { method: 'DELETE', role }),
};
