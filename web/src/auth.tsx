import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { PublicUser } from '@mogg/shared';
import { api } from './api';
import { closeSocket, getSocket } from './socket';

export interface AppConfig {
  versions: Record<string, string>;
  scoringMode: 'mock' | 'calibrated';
  eloEnabled: boolean;
  devMockScanner: boolean;
}
interface AuthState {
  user: PublicUser | null;
  loading: boolean;
  config: AppConfig | null;
  refresh: () => Promise<void>;
  setUser: (u: PublicUser | null) => void;
  logout: () => Promise<void>;
}
const Ctx = createContext<AuthState>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<AppConfig | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ user: PublicUser }>('/auth/me');
      setUser(r.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    api<AppConfig>('/config').then(setConfig).catch(() => {});
  }, [refresh]);

  useEffect(() => {
    if (user) getSocket();
    else closeSocket();
  }, [user?.id]);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
  };

  return <Ctx.Provider value={{ user, loading, config, refresh, setUser, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
