import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
export type RequestUpdate = {
  id: string;
  status: string;
  createdAt: string;
  request: { id: string; number: number; department: { name: string } };
};
export type RequestUpdates = { events: RequestUpdate[]; counts: Record<string, number> };
export function useRequestUpdates() {
  return useQuery<RequestUpdates>({
    queryKey: ['request-updates'],
    queryFn: () => api('/material-requests/updates'),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    retry: 1,
  });
}
export function requestUpdateMessage(event: RequestUpdate) {
  const number = `PED-${String(event.request.number).padStart(5, '0')}`;
  const labels: Record<string, string> = {
    AUTHORIZED: `Pedido ${number} autorizado`,
    SHIPPED: `Pedido ${number} enviado. Confirme o recebimento.`,
    REJECTED: `Pedido ${number} recusado. Consulte o motivo.`,
    PENDING: `Nova solicitação ${number} recebida`,
    RECEIVED: `Recebimento do pedido ${number} confirmado`,
  };
  return labels[event.status] || `Pedido ${number} atualizado`;
}
