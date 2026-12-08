import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PublicUser } from '@mogg/shared';
import { api } from '../api';
import { useAuth } from '../auth';

const PAGE = 50;
export const initials = (name: string) => name.slice(0, 1).toUpperCase();

export function LeaderboardPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<PublicUser[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/leaderboard?limit=${PAGE}&offset=${offset}`)
      .then((r) => { setItems(r.items); setTotal(r.total); })
      .catch((e) => setError(e.message));
  }, [offset]);

  const top10 = offset === 0 ? items.slice(0, 10) : [];
  return (
    <>
      <h1>Лидерборд</h1>
      {error && <p className="error">{error}</p>}
      {top10.length > 0 && (
        <>
          <h2>Топ-10</h2>
          <div className="grid cols-5">
            {top10.map((u) => (
              <Link key={u.id} to={`/u/${u.username}`} className="card top-card" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="place">#{u.rank}</div>
                <div className="avatar">{initials(u.username)}</div>
                <div><b>{u.username}</b></div>
                <div className="elo">{u.eloRating}</div>
                <div className="hint">3D-модель не опубликована</div>
              </Link>
            ))}
          </div>
        </>
      )}
      <h2>Общий рейтинг за всё время</h2>
      <div className="card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Место</th><th>Никнейм</th><th>Elo</th><th>Рейт. батлы</th><th>П / П / Н</th></tr></thead>
          <tbody>
            {items.map((u) => (
              <tr key={u.id} className={u.id === user?.id ? 'me' : ''}>
                <td>{u.rank}</td>
                <td><Link to={`/u/${u.username}`}>{u.username}</Link></td>
                <td><b>{u.eloRating}</b></td>
                <td>{u.ratedBattlesCount}</td>
                <td>{u.wins} / {u.losses} / {u.draws}</td>
              </tr>
            ))}
            {!items.length && <tr><td colSpan={5} className="muted">Пока нет участников</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>← Назад</button>
        <span className="muted">{total ? `${offset + 1}–${Math.min(offset + PAGE, total)} из ${total}` : ''}</span>
        <button className="btn" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Вперёд →</button>
        {user && <Link to="/search" className="btn primary">Найти соперника</Link>}
      </div>
    </>
  );
}
