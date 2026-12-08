import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import type { BattleDto } from '@mogg/shared';
import { useAuth } from './auth';
import { getSocket } from './socket';
import { LoginPage } from './pages/Login';
import { RegisterPage } from './pages/Register';
import { LeaderboardPage } from './pages/Leaderboard';
import { SearchPage } from './pages/Search';
import { ProfilePage } from './pages/Profile';
import { InvitationsPage } from './pages/Invitations';
import { BattleRoomPage } from './pages/BattleRoom';
import { ResultPage } from './pages/Result';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <p className="muted">Загрузка…</p>;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  return <>{children}</>;
}

/** Уведомление о новом приглашении на любом экране. */
function InviteToast() {
  const { user } = useAuth();
  const [invite, setInvite] = useState<BattleDto | null>(null);
  const nav = useNavigate();
  useEffect(() => {
    if (!user) return;
    const s = getSocket();
    const onInvite = (b: BattleDto) => setInvite(b);
    s.on('invite:new', onInvite);
    return () => void s.off('invite:new', onInvite);
  }, [user?.id]);
  useEffect(() => {
    if (!invite) return;
    const t = setTimeout(() => setInvite(null), Math.max(0, Date.parse(invite.inviteExpiresAt) - Date.now()));
    return () => clearTimeout(t);
  }, [invite]);
  if (!invite) return null;
  const from = invite.participants.find((p) => p.role === 'challenger')?.username;
  return (
    <div className="toast" role="status">
      <span>
        <b>{from}</b> приглашает вас на батл
      </span>
      <button className="btn primary" onClick={() => { setInvite(null); nav('/invitations'); }}>
        Открыть приглашения
      </button>
      <button className="btn ghost" aria-label="Закрыть" onClick={() => setInvite(null)}>×</button>
    </div>
  );
}

export function App() {
  const { user, logout, config } = useAuth();
  const nav = useNavigate();
  return (
    <>
      <header className="topbar">
        <Link to="/" className="logo">MOGG<span>BATTLE</span></Link>
        <nav>
          <NavLink to="/" end>Главная</NavLink>
          <NavLink to="/leaderboard">Лидерборд</NavLink>
          {user && <NavLink to="/search">Найти участника</NavLink>}
          {user && <NavLink to="/invitations">Приглашения</NavLink>}
          {user && <NavLink to={`/u/${user.username}`}>Профиль</NavLink>}
        </nav>
        <div className="spacer" />
        {user ? (
          <button className="btn ghost" onClick={async () => { await logout(); nav('/login'); }}>Выйти</button>
        ) : (
          <>
            <NavLink to="/login">Вход</NavLink>
            <NavLink to="/register" className="btn primary">Регистрация</NavLink>
          </>
        )}
      </header>
      {config?.scoringMode === 'mock' && (
        <div className="banner warn">
          Режим разработки: используется mock scoring (utility curves не откалиброваны).
          {config.eloEnabled ? ' DEV: Elo включён флагом разработки.' : ' Результаты батлов не меняют рейтинг Elo.'}
        </div>
      )}
      <main>
        <Routes>
          <Route path="/" element={<LeaderboardPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/u/:username" element={<ProfilePage />} />
          <Route path="/search" element={<RequireAuth><SearchPage /></RequireAuth>} />
          <Route path="/invitations" element={<RequireAuth><InvitationsPage /></RequireAuth>} />
          <Route path="/battles/:id" element={<RequireAuth><BattleRoomPage /></RequireAuth>} />
          <Route path="/battles/:id/result" element={<RequireAuth><ResultPage /></RequireAuth>} />
          <Route path="*" element={<p>Страница не найдена. <Link to="/">На главную</Link></p>} />
        </Routes>
      </main>
      <InviteToast />
      <footer className="footer muted">
        Face Score — игровая метрика модели Mogg Battle, а не медицинская или научная оценка. Видео обрабатывается
        локально в браузере и не отправляется на сервер; сохраняются только итоговый Score и коды качества.
      </footer>
    </>
  );
}
