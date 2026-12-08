import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, CircleDashed, Crown, RotateCw, ShieldAlert, Trophy, XCircle } from 'lucide-react';
import { Alert, Avatar, Button, LoadingScreen } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../app/AuthContext';

type BattleResult = { id: string; status: string; result_type: string | null; me: { id: string; username: string; avatar_url: string | null; rating: number }; opponent: { id: string; username: string; avatar_url: string | null; rating: number }; scores: Array<{ user_id: string; score: number; notes: string | null }>; rating_changes: Array<{ user_id: string; old_rating: number; new_rating: number; delta: number }>; score_difference: number | null };
export function ResultPage() {
  const { id = '' } = useParams(); const navigate = useNavigate(); const { refresh } = useAuth(); const [battle, setBattle] = useState<BattleResult | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const load = useCallback(async () => { try { const response = await api.get(`/battles/${id}`); setBattle(response.data.battle); setError(''); } catch (err) { setError(errorMessage(err)); } finally { setLoading(false); } }, [id]);
  useEffect(() => { void load(); const interval = window.setInterval(() => void load(), 3000); return () => window.clearInterval(interval); }, [load]);
  useEffect(() => { if (battle && ['COMPLETED', 'FAILED', 'CANCELLED'].includes(battle.status)) void refresh(); }, [battle?.status, refresh]);
  if (loading) return <LoadingScreen />;
  if (!battle) return <div className="content-page"><Alert>{error || 'Результат не найден'}</Alert><Button variant="secondary" onClick={() => navigate('/battles/new')}>К поиску соперника</Button></div>;
  const waiting = ['WAITING', 'ACTIVE', 'EVALUATING', 'ACCEPTED'].includes(battle.status);
  if (waiting) return <div className="result-page"><div className="result-status-icon pending"><CircleDashed size={28} /></div><div className="eyebrow">BATTLE / PROCESSING</div><h1>{battle.status === 'EVALUATING' ? 'Подсчитываем результат…' : 'Батл ещё не завершён'}</h1><p>{battle.status === 'EVALUATING' ? 'AI проверяет выбранные кадры. Результат и рейтинг появятся после проверки.' : 'Вернись в комнату, чтобы продолжить видеобатл.'}</p><Button onClick={() => navigate(`/battles/${id}`)}>Вернуться в комнату <ArrowRight size={16} /></Button></div>;
  const noRating = battle.result_type === 'NO_RATING' || battle.status === 'FAILED' || battle.status === 'CANCELLED';
  const myScore = battle.scores.find((entry) => entry.user_id === battle.me.id); const opponentScore = battle.scores.find((entry) => entry.user_id === battle.opponent.id);
  const myDelta = battle.rating_changes.find((entry) => entry.user_id === battle.me.id)?.delta ?? 0; const opponentDelta = battle.rating_changes.find((entry) => entry.user_id === battle.opponent.id)?.delta ?? 0;
  const iWon = Boolean(myScore && opponentScore && battle.result_type === 'WIN' && myScore.score > opponentScore.score);
  const draw = battle.result_type === 'DRAW';
  const myLeads = Boolean(myScore && opponentScore && myScore.score > opponentScore.score + 2);
  const opponentLeads = Boolean(myScore && opponentScore && opponentScore.score > myScore.score + 2);
  return <div className="result-page result-complete">
    <div className={`result-status-icon ${noRating ? 'no-rating' : draw ? 'draw' : 'winner'}`}>{noRating ? <ShieldAlert size={28} /> : draw ? <CheckCircle2 size={28} /> : <Trophy size={28} />}</div>
    <div className="eyebrow">MATCH REPORT / {id.slice(0, 8).toUpperCase()}</div>
    <h1>{noRating ? 'Без рейтинговой оценки' : draw ? 'Ничья.' : iWon ? 'Твоя победа.' : 'Матч завершён.'}</h1>
    <p className="result-subtitle">{battle.status === 'CANCELLED' ? 'Матч был отменён участником. Рейтинг не изменился.' : noRating ? 'AI-оценка не состоялась, поэтому Elo не изменился.' : draw ? 'Разница между результатами не превысила 2 балла.' : iWon ? 'Сегодня твой результат оказался выше.' : 'В этот раз соперник набрал больше баллов. Следующий матч может всё изменить.'}</p>
    {error && <Alert type="info">{error}</Alert>}
    <section className="result-versus-card"><div className={`result-player ${iWon && !noRating ? 'result-winner' : ''}`}><Avatar username={battle.me.username} url={battle.me.avatar_url} size="lg" /><div className="result-player-name">{battle.me.username}{iWon && !noRating && <Crown size={14} />}</div><span>YOU</span><strong className="result-score">{myScore?.score ?? '—'}</strong><small>AI SCORE / 100</small><div className={`result-elo-change ${myDelta > 0 ? 'positive' : myDelta < 0 ? 'negative' : ''}`}>{myDelta > 0 ? '+' : ''}{myDelta} ELO</div></div><div className="result-vs-mid"><span>VS</span><i></i><small>{noRating ? 'NO RATING' : draw ? 'DRAW' : 'FINAL'}</small></div><div className={`result-player ${!iWon && !draw && !noRating ? 'result-winner' : ''}`}><Avatar username={battle.opponent.username} url={battle.opponent.avatar_url} size="lg" /><div className="result-player-name">{battle.opponent.username}{!iWon && !draw && !noRating && <Crown size={14} />}</div><span>OPPONENT</span><strong className="result-score">{opponentScore?.score ?? '—'}</strong><small>AI SCORE / 100</small><div className={`result-elo-change ${opponentDelta > 0 ? 'positive' : opponentDelta < 0 ? 'negative' : ''}`}>{opponentDelta > 0 ? '+' : ''}{opponentDelta} ELO</div></div></section>
    {!noRating && myScore && opponentScore && <section className="result-score-comparison" aria-label="Сравнение AI-оценок">
      <div className="result-score-comparison-heading"><div><strong>Кто набрал больше баллов?</strong><small>Шкала от 0 до 100 · разница до 2 баллов считается ничьей</small></div><span className="result-leader-label">{draw ? 'Ничья' : iWon ? `Лидирует ${battle.me.username}` : `Лидирует ${battle.opponent.username}`}</span></div>
      <div className="result-score-row"><span>{battle.me.username}{myLeads && <em className="result-score-leading">ЛИДЕР</em>}</span><div className="result-score-track"><i className={myLeads ? 'is-leading' : ''} style={{ width: `${myScore.score}%` }} /></div><strong>{myScore.score}</strong></div>
      <div className="result-score-row"><span>{battle.opponent.username}{opponentLeads && <em className="result-score-leading">ЛИДЕР</em>}</span><div className="result-score-track"><i className={opponentLeads ? 'is-leading' : ''} style={{ width: `${opponentScore.score}%` }} /></div><strong>{opponentScore.score}</strong></div>
    </section>}
    {!noRating && <section className="result-notes-grid">{[{ player: battle.me, evaluation: myScore }, { player: battle.opponent, evaluation: opponentScore }].map(({ player, evaluation }) => <article key={player.id} className="result-note-card"><div><Avatar username={player.username} url={player.avatar_url} size="sm" /><strong>{player.username}</strong></div><p>{evaluation?.notes || 'Нейтральный комментарий недоступен.'}</p></article>)}</section>}
    <div className="result-disclaimer"><ShieldAlert size={16} /><span>Оценка субъективна и предназначена только для развлечения. Она не является объективным измерением красоты или ценности человека. Кадры не сохраняются приложением.</span></div>
    <div className="result-actions"><Button onClick={() => navigate('/battles/new')}><RotateCw size={16} /> Новый батл</Button><Link to={`/profile/${battle.me.id}`} className="button button-secondary">Мой профиль <ArrowRight size={16} /></Link><Link to="/leaderboard" className="text-link"><ArrowLeft size={15} /> К рейтингу</Link></div>
  </div>;
}
