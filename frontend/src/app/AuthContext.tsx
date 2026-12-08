import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { connectSocket, disconnectSocket } from '../lib/socket';

export type CurrentUser = { id: string; username: string; email: string; group_name: string; avatar_url: string | null; rating: number; is_adult_confirmed: boolean; created_at: string };
type AuthContextValue = { user: CurrentUser | null; loading: boolean; refresh: () => Promise<void>; login: (email: string, password: string) => Promise<void>; register: (body: { username: string; email: string; password: string; group_name: string }) => Promise<void>; logout: () => Promise<void> };
const AuthContext = createContext<AuthContextValue | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { const response = await api.get('/auth/me'); setUser(response.data.user); }
    catch { setUser(null); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (user) connectSocket();
    else disconnectSocket();
    return () => { if (!user) disconnectSocket(); };
  }, [user]);
  const login = useCallback(async (email: string, password: string) => {
    const response = await api.post('/auth/login', { email, password });
    setUser(response.data.user);
  }, []);
  const register = useCallback(async (body: { username: string; email: string; password: string; group_name: string }) => {
    const response = await api.post('/auth/register', body);
    setUser(response.data.user);
  }, []);
  const logout = useCallback(async () => {
    try { await api.post('/auth/logout'); } finally { setUser(null); disconnectSocket(); }
  }, []);
  const value = useMemo(() => ({ user, loading, refresh, login, register, logout }), [user, loading, refresh, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}
