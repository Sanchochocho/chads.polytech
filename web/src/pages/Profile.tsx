import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { PublicUser } from '@mogg/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { initials } from './Leaderboard';

export function ProfilePage() {
  const { username } = useParams();
  const { user: me, setUser } = useAuth();
  const nav = useNavigate();
  const [u, setU] = useState<PublicUser | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [edit, setEdit] = useState<{ group: string; showGroup: boolean } | null>(null);
  const isMe = me && u && me.id === u.id;

  useEffect(() => {
    setError('');
    api(`/users/by-username/${encodeURIComponent(username!)}`).then((r) => setU(r.user)).catch((e) => setError(e.message));
  }, [username]);

  const invite = async () => {
    setError('');
    try {
      await api('/battles', { method: 'POST', body: { opponentId: u!.id } });
      nav('/invitations?tab=outgoing');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const startEdit = async () => {
    const r = await api('/auth/me');
    setEdit({ group: r.group ?? '', showGroup: r.showGroup });
  };
  const save = async () => {
    const r = await api('/users/me', { method: 'PATCH', body: { group: edit!.group || null, showGroup: edit!.showGroup } });
    setU(r.user);
    setUser(r.user);
    setEdit(null);
    setMsg('Профиль сохранён');
  };

  if (error && !u) return <p className="error">{error}</p>;
  if (!u) return <p className="muted">Загрузка…</p>;
  return (
    <div className="card">
      <div className="row">
        <span className="avatar">{initials(u.username)}</span>
        <div>
          <h1 style={{ margin: 0 }}>{u.username}</h1>
          {u.group && <div className="muted">Группа: {u.group}</div>}
        </div>
        <div className="spacer" />
        {me && !isMe && <button className="btn primary" onClick={invite}>Пригласить на батл</button>}
        {isMe && !edit && <button className="btn" onClick={startEdit}>Редактировать профиль</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {msg && <p className="ok">{msg}</p>}
      <div className="stats">
        <div className="stat"><span className="muted">Место</span><b>#{u.rank}</b></div>
        <div className="stat"><span className="muted">Elo</span><b>{u.eloRating}</b></div>
        <div className="stat"><span className="muted">Батлов</span><b>{u.battlesCount}</b></div>
        <div className="stat"><span className="muted">Рейтинговых</span><b>{u.ratedBattlesCount}</b></div>
        <div className="stat"><span className="muted">Победы</span><b>{u.wins}</b></div>
        <div className="stat"><span className="muted">Поражения</span><b>{u.losses}</b></div>
        <div className="stat"><span className="muted">Ничьи</span><b>{u.draws}</b></div>
      </div>
      <p className="hint">Победы, поражения и ничьи считаются по рейтинговым батлам; рейтинг и статистику рассчитывает сервер.</p>
      {edit && (
        <div className="card" style={{ marginTop: 12 }}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <label>Группа<input type="text" value={edit.group} maxLength={64} onChange={(e) => setEdit({ ...edit, group: e.target.value })} /></label>
            <label className="row" style={{ color: 'var(--text)' }}>
              <input type="checkbox" checked={edit.showGroup} onChange={(e) => setEdit({ ...edit, showGroup: e.target.checked })} />
              Показывать группу в публичном профиле
            </label>
            <div className="row"><button className="btn primary">Сохранить</button><button type="button" className="btn" onClick={() => setEdit(null)}>Отмена</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
