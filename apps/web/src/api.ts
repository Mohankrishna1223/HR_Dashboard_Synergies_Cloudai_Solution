export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

export function getAuthToken(): string | null {
  return localStorage.getItem('synergy_hr_token');
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem('synergy_hr_token', token);
  } else {
    localStorage.removeItem('synergy_hr_token');
  }
}

async function apiRequest(path: string, options: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error((data as { error?: string }).error || `Request failed (${res.status})`) as Error & {
      status?: number;
      validation?: { errors: string[]; warnings: string[] };
    };
    err.status = res.status;
    if ((data as { validation?: { errors: string[]; warnings: string[] } }).validation) {
      err.validation = (data as { validation: { errors: string[]; warnings: string[] } }).validation;
    }
    throw err;
  }

  return res;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await apiRequest(path, options);
  return response.json().catch(() => ({})) as Promise<T>;
}

export async function fetchPrivatePdf(campaignId: string, recipientId: string): Promise<Blob> {
  const response = await apiRequest(`/campaigns/${encodeURIComponent(campaignId)}/recipients/${encodeURIComponent(recipientId)}/pdf`);
  return response.blob();
}

export function getPrivatePdfUrl(campaignId: string, recipientId: string): string {
  const token = getAuthToken() || '';
  return `${API_BASE}/campaigns/${campaignId}/recipients/${recipientId}/pdf?token=${encodeURIComponent(token)}`;
}
