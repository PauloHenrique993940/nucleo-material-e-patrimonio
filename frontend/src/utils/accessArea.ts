export type AccessArea = 'management' | 'portal';
export function accessArea(pathname = window.location.pathname): AccessArea {
  return pathname === '/pedidos' || pathname.startsWith('/pedidos/') ? 'portal' : 'management';
}
export const rememberedLoginKey = (area: AccessArea) =>
  area === 'portal' ? 'nucleo-portal-remembered-login' : 'nucleo-remembered-login';

