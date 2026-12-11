import type { AccessArea } from '../utils/accessArea';
import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import type { User } from '../types';
const Context = createContext<{
  user: User | null;
  ready: boolean;
  refreshUser: () => Promise<void>;
  selectCoordination: (departmentId: string) => Promise<void>;
  login: (login: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  toast: (message: string, error?: boolean) => void;
  dark: boolean;
  toggleTheme: () => void;
}>(null!);
export const useApp = () => useContext(Context);
export function AppProvider({
  children,
  area = 'management',
}: {
  children: ReactNode;
  area?: AccessArea;
}) {
  const cache = useQueryClient();
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [message, setMessage] = useState<{ text: string; error: boolean } | null>(null),
    [dark, setDark] = useState(localStorage.getItem('nucleo-theme') === 'dark');
  useEffect(() => {
    // Remove tokens left by previous releases after switching to HttpOnly cookies.
    localStorage.removeItem('nucleo-token');
    localStorage.removeItem('nucleo-portal-token');
    api<User>('/auth/me', 'GET', undefined, area)
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setReady(true));
    const expire = (event: Event) => {
      const expiredArea = (event as CustomEvent<{ area?: AccessArea }>).detail?.area;
      if (expiredArea && expiredArea !== area) return;
      setUser(null);
      cache.clear();
    };
    window.addEventListener('session-expired', expire);
    return () => window.removeEventListener('session-expired', expire);
  }, [cache, area]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('nucleo-theme', dark ? 'dark' : 'light');
  }, [dark]);
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => setMessage(null), 5000);
      return () => clearTimeout(id);
    }
  }, [message]);
  useEffect(() => {
    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('nucleo-dashboard') : null;
    const refresh = () => {
      void cache.invalidateQueries({ queryKey: ['dashboard'] });
      void cache.invalidateQueries({ queryKey: ['stock-alerts'] });
      for (const key of [
        'request-updates',
        'material-requests',
        'material-request-detail',
        'coordination-catalog',
      ])
        void cache.invalidateQueries({ queryKey: [key] });
    };
    const changed = () => {
      refresh();
      channel?.postMessage('changed');
    };
    window.addEventListener('dashboard-changed', changed);
    if (channel) channel.onmessage = refresh;
    return () => {
      window.removeEventListener('dashboard-changed', changed);
      channel?.close();
    };
  }, [cache]);
  const login = async (login: string, password: string) => {
    const d = await api<{ user: User }>(
      area === 'portal' ? '/auth/portal/login' : '/auth/login',
      'POST',
      { login, password },
      area,
    );
    cache.clear();
    setUser(d.user);
  };
  const logout = async () => {
    try {
      await api('/auth/logout', 'POST', undefined, area);
    } finally {
      setUser(null);
      cache.clear();
    }
  };
  const toast = useCallback((text: string, error = false) => setMessage({ text, error }), []);
  return (
    <Context.Provider
      value={{
        user,
        ready,
        selectCoordination: async (departmentId) => {
          const selected = await api<User>(
            '/material-requests/select-coordination',
            'POST',
            { departmentId },
            area,
          );
          cache.clear();
          setUser(selected);
        },
        refreshUser: async () => setUser(await api<User>('/auth/me', 'GET', undefined, area)),
        login,
        logout,
        toast,
        dark,
        toggleTheme: () => setDark((v) => !v),
      }}
    >
      {children}
      {message && (
        <div
          className={`toast ${message.error ? 'error' : ''}`}
          role={message.error ? 'alert' : 'status'}
        >
          {message.text}
          <button aria-label="Fechar aviso" onClick={() => setMessage(null)}>
            ×
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
