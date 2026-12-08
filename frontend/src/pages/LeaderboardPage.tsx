import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Crown, Medal, RefreshCw, Trophy, TrendingUp } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { Avatar } from '../components/ui';
import { Avatar3D } from '../components/Avatar3D';
import { Alert, Button, EmptyState, PageHeader, LoadingScreen } from '../components/ui';

type Entry = { rank: number; user: { id: string; username: string; avatar_url: string | null }; rating: number; stats: { battles: number; wins: number; losses: number; draws: number; win_rate: number }; model_url: string | null };
export function LeaderboardPage() {
  const [entries, setEntries] = useState<Entry[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [refresh, setRefresh] = useState(0);
  useEffect(() => { let active = true; setLoading(true); api.get('/leaderboard?limit=50').then((response) => { if (active) setEntries(response.data.users); }).catch((err) => { if (active) setError(errorMessage(err)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [refresh]);
  if (loading) return <LoadingScreen />;
  const topThree = entries.slice(0, 3);
  return <div className="content-page leaderboard-page">
    <PageHeader eyebrow="GLOBAL RANKING / ALL TIME" title="Таблица лидеров" subtitle="Рейтинг Elo обновляется после завершённого матча с валидной AI-оценкой. Чем выше рейтинг — тем выше позиция." action={<Button variant="secondary" onClick={() => setRefresh((x) => x + 1)}><RefreshCw size={15} /> Обновить</Button>} />
    {error && <Alert>{error}</Alert>}
    {entries.length === 0 ? <EmptyState icon={Trophy} title="Пока нет участников" description="После регистрации игроки появятся в таблице лидеров." /> : <>
      <section className="podium-grid">{topThree.map((entry) => <article className={`podium-card podium-${entry.rank}`} key={entry.user.id}><div className="podium-heading"><span>RANK / {String(entry.rank).padStart(2, '0')}</span>{entry.rank === 1 ? <Crown size={19} /> : <Medal size={18} />}</div><Avatar3D modelUrl={entry.model_url} tint={entry.rank === 1 ? '#c9ff83' : entry.rank === 2 ? '#b8b8d5' : '#e9a77c'} /><Link to={`/profile/${entry.user.id}`} className="podium-name">{entry.user.username}<ArrowUpRight size={14} /></Link><div className="podium-rating">{entry.rating}<span> ELO</span></div><div className="podium-meta"><span>{entry.stats.wins} побед</span><span>{entry.stats.win_rate}% win rate</span></div></article>)}</section>
      {entries.slice(3, 10).length > 0 && <section className="top10-secondary"><div className="table-section-heading"><div><div className="eyebrow">TOP 04—10 / INTERACTIVE MODELS</div><h2>Следом за лидерами</h2></div><span className="total-count">DRAG TO ROTATE</span></div><div className="top10-grid">{entries.slice(3, 10).map((entry) => <article className="top10-mini-card" key={entry.user.id}><div className="top10-mini-rank">#{String(entry.rank).padStart(2, '0')} <span>TOP PLAYER</span></div><Avatar3D modelUrl={entry.model_url} tint={['#a78bfa', '#80e8d5', '#e9a77c', '#a7c9ff'][entry.rank % 4]} /><Link to={`/profile/${entry.user.id}`} className="top10-mini-name">{entry.user.username}</Link><strong>{entry.rating}<small> ELO</small></strong></article>)}</div></section>}
      <section className="leaderboard-table-section"><div className="table-section-heading"><div><div className="eyebrow">RANKING / 01—50</div><h2>Все участники</h2></div><span className="total-count">{entries.length} PLAYERS</span></div><div className="leaderboard-table-wrap"><table className="leaderboard-table"><thead><tr><th>Место</th><th>Игрок</th><th>Рейтинг</th><th>Матчи</th><th>Победы</th><th>Win rate</th></tr></thead><tbody>{entries.map((entry) => <tr key={entry.user.id}><td><span className={`rank-number ${entry.rank <= 3 ? 'rank-highlight' : ''}`}>{String(entry.rank).padStart(2, '0')}</span></td><td><Link to={`/profile/${entry.user.id}`} className="table-player"><Avatar username={entry.user.username} url={entry.user.avatar_url} size="sm" /><span>{entry.user.username}</span>{entry.rank <= 10 && <span className="model-tag">3D MODEL</span>}</Link></td><td><strong className="table-rating">{entry.rating}</strong></td><td>{entry.stats.battles}</td><td>{entry.stats.wins}</td><td><span className="winrate"><TrendingUp size={14} /> {entry.stats.win_rate}%</span></td></tr>)}</tbody></table></div></section>
    </>}
    <div className="leaderboard-note"><Trophy size={17} /><span>Топ-10 поддерживает интерактивные 3D-модели: перетаскивай их мышью или касанием, чтобы вращать.</span></div>
  </div>;
}
