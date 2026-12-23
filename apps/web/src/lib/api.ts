export type RoleCode = 'DISPATCHER' | 'DRIVER' | 'WAREHOUSE_OPERATOR' | 'CUSTOMER' | 'FLEET_ADMIN';

export interface SessionUser {
  userId: string;
  email: string;
  fullName: string;
  tenantId: string;
  role: RoleCode;
  warehouseId: string | null;
  driverId: string | null;
  customerId: string | null;
}

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_API_BASE;
  return localStorage.getItem('rs_api_base')?.trim() || DEFAULT_API_BASE;
}

export function setApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const cleaned = url.trim().replace(/\/+$/, '');
  if (cleaned) localStorage.setItem('rs_api_base', cleaned);
}

export function resetApiBaseUrl(): string {
  if (typeof window !== 'undefined') localStorage.removeItem('rs_api_base');
  return DEFAULT_API_BASE;
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('rs_access_token');
}

export function getStoredUser(): SessionUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('rs_user');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionUser;
  } catch {
    return null;
  }
}

export function saveSession(accessToken: string, refreshToken: string, user: SessionUser): void {
  localStorage.setItem('rs_access_token', accessToken);
  localStorage.setItem('rs_refresh_token', refreshToken);
  localStorage.setItem('rs_user', JSON.stringify(user));
}

export function clearSession(): void {
  localStorage.removeItem('rs_access_token');
  localStorage.removeItem('rs_refresh_token');
  localStorage.removeItem('rs_user');
}

export async function apiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers,
  });

  const json = await res.json().catch(() => ({ success: false, error: { message: 'Invalid JSON response' } }));
  if (!res.ok || json.success === false) {
    throw new Error(json?.error?.message || json?.detail || `Request failed (${res.status})`);
  }
  return json.data as T;
}
