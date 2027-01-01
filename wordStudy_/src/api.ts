import { appBaseUrl } from './basePath';
export class ApiError extends Error { constructor(message: string, public status: number, public code?: string) { super(message); } }
let csrfToken = '';
export function setCsrfToken(token: string) { csrfToken = token; }

export async function api<T>(path: string, method = 'GET', body?: object, expectedUser?: string): Promise<T> {
  const response = await fetch(`${appBaseUrl}api/${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken } : {}), ...(expectedUser ? { 'X-Study-User': expectedUser } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new ApiError(data.message || `HTTP ${response.status}`, response.status, typeof data.code === 'string' ? data.code : undefined);
  return data as T;
}
