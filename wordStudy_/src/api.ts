import { appBaseUrl } from './basePath';
let csrfToken = '';
export function setCsrfToken(token: string) { csrfToken = token; }

export async function api<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const response = await fetch(`${appBaseUrl}api/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || `HTTP ${response.status}`);
  return data as T;
}
