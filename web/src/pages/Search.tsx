import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { PublicUser } from '@mogg/shared';
import { api } from '../api';
import { initials } from './Leaderboard';

export function SearchPage() {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<PublicUser[] | null>(null);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      setItems((await api(`/users/search?q=${encodeURIComponent(q.trim())}`)).items);
    } catch (err: any) {
      setError(err.message);
      setItems(null);
    }
  };

  return (
    <>
      <h1>Найти участника</h1>
      <form className="row" onSubmit={submit} role="search">
        <input type="search" placeholder="Часть никнейма" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Никнейм" required maxLength={24} />
        <button className="btn primary">Найти</button>
      </form>
      {error && <p className="error">{error}</p>}
      {items && (
        <div className="grid" style={{ marginTop: 16 }}>
          {items.length === 0 && <p className="muted">Никого не нашли. Попробуйте другую часть никнейма.</p>}
          {items.map((u) => (
            <Link key={u.id} to={`/u/${u.username}`} className="card row" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="avatar sm">{initials(u.username)}</span>
              <b>{u.username}</b>
              <span className="muted">#{u.rank} · {u.eloRating} Elo</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
