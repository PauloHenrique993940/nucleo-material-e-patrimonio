import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';

export type DashboardData = {
  cards: {
    materials: number;
    quantity: number;
    low: number;
    empty: number;
    entries: number;
    exits: number;
    value: number;
    assets: number;
  };
  series: { key: string; month: string; entrada: number; saida: number; estoque: number }[];
  top: { name: string; quantity: number }[];
  categories: { name: string; value: number }[];
  latest: {
    id: string;
    date: string;
    type: 'IN' | 'OUT';
    quantity: number;
    material: { name: string; code: string };
    user: { name: string };
    department: { name: string } | null;
  }[];
  alerts: { id: string; name: string; quantity: number; status: string }[];
};

export function useDashboard() {
  return useQuery<DashboardData>({
    queryKey: ['dashboard'],
    queryFn: () => api<DashboardData>('/dashboard'),
    staleTime: 0,
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
}
