import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ERROR_MESSAGES_RU, type BattleDto, type ErrorCode } from '@mogg/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { STATUS_RU } from './Invitations';

export function ResultPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [b, setB] = useState<BattleDto | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/battles/${id}`).then((r) => setB(r.battle)).catch((e) => setError(e.message));
  }, [id]);
  if (error) return <p className="error">{error}</p>;
  if (!b) return <p className="muted">Загрузка…</p>;

  const me = b.participants.find((p) => p.userId === user!.id)!;
  const other = b.participants.find((p) => p.userId !== user!.id)!;
  const completed = b.status === 'COMPLETED' || b.status === 'COMPLETED_UNRANKED';
  const myResult = !completed ? null : b.outcome === 'DRAW' ? 'DRAW' : b.winnerId === me.userId ? 'WIN' : 'LOSS';
  const RU = { WIN: 'ПОБЕДА', LOSS: 'ПОРАЖЕНИЕ', DRAW: 'НИЧЬЯ' } as const;

  return (
    <div className="card">
      <h1>Результат батла</h1>
      {completed ? (
        <div className={`result-big ${myResult}`}>{RU[myResult!]} <span className="muted" style={{ fontSize: 16 }}>({myResult})</span></div>
      ) : (
        <div className="result-big LOSS" style={{ fontSize: 30 }}>{b.status === 'NO_VALID_SCAN' ? 'NO_VALID_SCAN' : 'ABORTED'} · {STATUS_RU[b.status]}</div>
      )}
      {b.errorCode && <p className="muted">Причина: {ERROR_MESSAGES_RU[b.errorCode as ErrorCode] ?? b.errorCode} <code>({b.errorCode})</code></p>}
      {!completed && <p>Рейтинг Elo не изменился: технический исход не считается поражением.</p>}

      {completed && (
        <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 16 }}>
          {[me, other].map((p) => (
            <div key={p.userId} className="stat">
              <span className="muted">{p.userId === me.userId ? 'Вы' : p.username} · Face Score</span>
              <div className="score">{p.finalScore}</div>
              <div>
                {p.ratingDelta != null
                  ? <>Elo: {p.ratingBefore} → <b>{p.ratingAfter}</b> ({p.ratingDelta > 0 ? '+' : ''}{p.ratingDelta})</>
                  : <span className="muted">Elo не изменился</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="hint">Правило ничьей: |ScoreA − ScoreB| ≤ 2.0. Победитель определяется по Face Score; Elo не влияет на исход.</p>
      {completed && b.status === 'COMPLETED_UNRANKED' && (
        <p className="banner warn" style={{ borderRadius: 8 }}>
          {b.scoringMode === 'mock'
            ? 'Использован mock/development scoring: результат не влияет на рейтинг.'
            : 'Матч без рейтинга: превышен лимит 3 рейтинговых батлов этой пары за 24 часа.'}
        </p>
      )}
      <p className="hint">
        Версии: {b.versions.geometry} · {b.versions.quality} · {b.versions.scoring} ({b.scoringMode}) · {b.versions.rating}
      </p>
      <div className="row">
        <Link className="btn" to={`/u/${other.username}`}>Профиль соперника</Link>
        <Link className="btn" to={`/u/${me.username}`}>Мой профиль</Link>
        <Link className="btn primary" to="/leaderboard">Лидерборд</Link>
      </div>
    </div>
  );
}
