import { accessArea, type AccessArea } from '../utils/accessArea';
const base = import.meta.env.VITE_API_URL || '/api';
export async function api<T = unknown>(
  path: string,
  method = 'GET',
  body?: unknown,
  area: AccessArea = accessArea(),
): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      'X-Access-Area': area,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    credentials: 'include',
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    if (response.status === 401 && !['/auth/login', '/auth/portal/login'].includes(path))
      window.dispatchEvent(new CustomEvent('session-expired', { detail: { area } }));
    throw new Error(data?.message || 'Não foi possível concluir a operação.');
  }
  if (method.toUpperCase() !== 'GET' && !path.startsWith('/auth/'))
    window.dispatchEvent(new Event('dashboard-changed'));
  return data;
}
