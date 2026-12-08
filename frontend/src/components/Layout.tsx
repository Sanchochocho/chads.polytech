import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ArrowUpRight, LogOut, Swords, Trophy, UserRound, Zap } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { Button, Avatar } from './ui';
import { InvitationNotifications } from './InvitationNotifications';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  async function handleLogout() { await logout(); navigate('/'); }
  return <div className="app-shell">
    <header className="topbar">
      <Link to="/" className="brand"><span className="brand-mark">M</span><span className="brand-name">MOGG<span>BATTLE</span></span></Link>
      <nav className="main-nav">
        <NavLink to="/leaderboard" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}><Trophy size={16} /> Рейтинг</NavLink>
        {user && <NavLink to="/battles/new" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}><Swords size={16} /> Батл</NavLink>}
      </nav>
      <div className="topbar-actions">
        {user ? <>
          <Link to={`/profile/${user.id}`} className="user-chip"><Avatar username={user.username} url={user.avatar_url} size="sm" /><span>{user.username}</span><b>{user.rating}</b></Link>
          <button className="icon-button logout-button" onClick={() => void handleLogout()} title="Выйти"><LogOut size={17} /></button>
        </> : <><Link to="/login" className="login-link">Войти</Link><Button onClick={() => navigate('/register')}><span>Начать</span><ArrowUpRight size={16} /></Button></>}
      </div>
    </header>
    <main className="main-content">{children}</main>
    {user && <InvitationNotifications />}
    <footer className="site-footer"><div className="footer-brand"><span className="brand-mark small">M</span><span>MOGG BATTLE</span></div><span>Приватные батлы. Честная игра. Никакой записи.</span><span className="footer-right"><Zap size={13} /> BETA / 2026</span></footer>
  </div>;
}
