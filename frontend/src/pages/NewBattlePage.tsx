import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Bell, Check, Clock3, Search, Send, Swords, UserRound, X, XCircle } from 'lucide-react';
import { Button, Field, Alert, Avatar, EmptyState, LoadingScreen, PageHeader } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { connectSocket } from '../lib/socket';

type FoundUser = { id: string; username: string; group_name: string; avatar_url: string | null; rating: number };
type Invitation = { id: string; battle_id: string; status: string; expires_at: string; created_at: string; user: FoundUser };
const activeStatuses = ['ACCEPTED', 'WAITING', 'ACTIVE', 'EVALUATING'];

function invitationLabel(status: string) {
  if (status === 'PENDING') return 'Ожидает ответа';
  if (status === 'ACCEPTED' || status === 'WAITING') return 'Принято · комната ожидает';
  if (status === 'ACTIVE' || status === 'EVALUATING') return 'Батл идёт';
  if (status === 'DECLINED') return 'Отклонено';
  if (status === 'EXPIRED') return 'Истекло';
  if (status === 'CANCELLED') return 'Отменено';
  if (status === 'COMPLETED' || status === 'FAILED') return 'Завершено';
  return status;
}

export function NewBattlePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoundUser[]>([]);
  const [incoming, setIncoming] = useState<Invitation[]>([]);
  const [outgoing, setOutgoing] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [workingId, setWorkingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadInvitations = useCallback(async () => {
    try {
      const [incomingResponse, outgoingResponse] = await Promise.all([
        api.get<{ invitations: Invitation[] }>('/battles/invitations/incoming'),
        api.get<{ invitations: Invitation[] }>('/battles/invitations/outgoing'),
      ]);
      setIncoming(incomingResponse.data.invitations);
      setOutgoing(outgoingResponse.data.invitations);
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInvitations();
    const socket = connectSocket();
    const reload = () => { void loadInvitations(); };
    socket.on('battle:invitation_received', reload);
    socket.on('battle:invitation_updated', reload);
    socket.on('connect', reload);
    const poll = window.setInterval(reload, 5000);
    return () => {
      socket.off('battle:invitation_received', reload);
      socket.off('battle:invitation_updated', reload);
      socket.off('connect', reload);
      window.clearInterval(poll);
    };
  }, [loadInvitations]);

  useEffect(() => {
    const opponentId = params.get('opponent');
    if (!opponentId) return;
    api.get(`/users/${opponentId}`).then((response) => setResults([{
      id: response.data.user.id,
      username: response.data.user.username,
      group_name: response.data.user.group_name,
      avatar_url: response.data.user.avatar_url,
      rating: response.data.user.rating,
    }])).catch(() => undefined);
  }, [params]);

  const pendingIncoming = useMemo(() => incoming.filter((item) => item.status === 'PENDING' && new Date(item.expires_at).getTime() > Date.now()), [incoming]);
  const recentOutgoing = useMemo(() => outgoing.slice(0, 8), [outgoing]);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setError('');
    try {
      const response = await api.get('/users/search', { params: { q: query.trim() } });
      setResults(response.data.users);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSearching(false);
    }
  }

  async function invite(found: FoundUser) {
    setWorkingId(found.id);
    setError('');
    setNotice('');
    try {
      await api.post('/battles/invitations', { opponent_id: found.id });
      setNotice(`Приглашение отправлено игроку ${found.username}. Оно действует две минуты.`);
      await loadInvitations();
    } catch (cause) {
      setError(errorMessage(cause));
      await loadInvitations();
    } finally {
      setWorkingId('');
    }
  }

  async function respond(battleId: string, action: 'accept' | 'decline') {
    setWorkingId(battleId);
    setError('');
    try {
      await api.post(`/battles/${battleId}/${action}`);
      if (action === 'accept') navigate(`/battles/${battleId}`);
      else setNotice('Приглашение отклонено.');
      await loadInvitations();
    } catch (cause) {
      setError(errorMessage(cause));
      await loadInvitations();
    } finally {
      setWorkingId('');
    }
  }

  async function cancelInvitation(invitation: Invitation) {
    setWorkingId(invitation.id);
    setError('');
    try {
      await api.post(`/battles/${invitation.battle_id}/cancel`);
      setNotice(`Приглашение игроку ${invitation.user.username} отменено.`);
      await loadInvitations();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorkingId('');
    }
  }

  if (loading) return <LoadingScreen />;

  return (
    <div className="content-page new-battle-page matchmaking-page">
      <PageHeader eyebrow="ПРИВАТНЫЙ МАТЧ · 1 НА 1" title="Найти соперника" subtitle="Выбери участника и отправь приглашение. Видеокомната откроется после принятия." />
      {error && <Alert>{error}</Alert>}
      {notice && <Alert type="success">{notice}</Alert>}

      <section className="matchmaking-search-card">
        <div className="matchmaking-card-heading">
          <div><span className="matchmaking-step">01</span><div><h2>Поиск игрока</h2><p>Найди никнейм соперника</p></div></div>
          <Search size={20} />
        </div>
        <form className="search-form" onSubmit={search}>
          <Field label="Никнейм" placeholder="Например, player_two" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={24} required />
          <Button type="submit" loading={searching}><Search size={16} /> Найти</Button>
        </form>
        {results.length > 0 ? (
          <div className="matchmaking-results">
            {results.map((found) => {
              const outgoingRelation = outgoing.find((item) => item.user.id === found.id && (item.status === 'PENDING' || activeStatuses.includes(item.status)));
              const incomingRelation = incoming.find((item) => item.user.id === found.id && item.status === 'PENDING');
              const activeRelation = outgoingRelation && activeStatuses.includes(outgoingRelation.status)
                ? outgoingRelation
                : incoming.find((item) => item.user.id === found.id && activeStatuses.includes(item.status));
              return (
                <article className="matchmaking-player" key={found.id}>
                  <Avatar username={found.username} url={found.avatar_url} />
                  <div className="matchmaking-player-copy"><Link to={`/profile/${found.id}`}>{found.username}</Link><small>{found.group_name || 'Участник'}</small></div>
                  <strong className="matchmaking-rating">{found.rating} <small>ELO</small></strong>
                  {incomingRelation ? (
                    <div className="matchmaking-search-state">
                      <span>Этот игрок уже пригласил тебя</span>
                      <div className="matchmaking-invitation-actions">
                        <Button loading={workingId === incomingRelation.id} onClick={() => void respond(incomingRelation.battle_id, 'accept')}><Check size={15} /> Принять</Button>
                        <Button variant="secondary" disabled={workingId === incomingRelation.id} onClick={() => void respond(incomingRelation.battle_id, 'decline')}><X size={15} /> Отклонить</Button>
                      </div>
                    </div>
                  ) : outgoingRelation?.status === 'PENDING' ? (
                    <div className="matchmaking-search-state">
                      <span className="matchmaking-state-pill">Приглашение отправлено · ожидаем ответ</span>
                      <Button variant="secondary" loading={workingId === outgoingRelation.id} onClick={() => void cancelInvitation(outgoingRelation)}><XCircle size={15} /> Отменить</Button>
                    </div>
                  ) : activeRelation ? (
                    <div className="matchmaking-search-state">
                      <span className="matchmaking-state-pill is-active">{invitationLabel(activeRelation.status)}</span>
                      <Button onClick={() => navigate(`/battles/${activeRelation.battle_id}`)}>Открыть батл <ArrowRight size={15} /></Button>
                    </div>
                  ) : (
                    <Button loading={workingId === found.id} onClick={() => void invite(found)}><Send size={15} /> Пригласить</Button>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="matchmaking-empty"><Search size={18} /><span>Введите никнейм и нажмите «Найти».</span></div>
        )}
      </section>

      <div className="matchmaking-columns">
        <section className="matchmaking-list-card">
          <div className="matchmaking-card-heading"><div><span className="matchmaking-step">02</span><div><h2>Входящие</h2><p>Приглашения от игроков</p></div></div><span className="matchmaking-count">{pendingIncoming.length}</span></div>
          {pendingIncoming.length ? pendingIncoming.map((item) => (
            <article className="matchmaking-invitation" key={item.id}>
              <Avatar username={item.user.username} url={item.user.avatar_url} />
              <div className="matchmaking-player-copy"><strong>{item.user.username}</strong><small>{item.user.rating} ELO · до {new Date(item.expires_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</small></div>
              <div className="matchmaking-invitation-actions">
                <Button aria-label="Принять приглашение" loading={workingId === item.id} onClick={() => void respond(item.battle_id, 'accept')}><Check size={15} /> Принять</Button>
                <Button aria-label="Отклонить приглашение" variant="secondary" disabled={workingId === item.id} onClick={() => void respond(item.battle_id, 'decline')}><X size={15} /></Button>
              </div>
            </article>
          )) : <EmptyState icon={Bell} title="Приглашений пока нет" description="Новое приглашение появится здесь и во всплывающем уведомлении на любой странице." />}
        </section>

        <section className="matchmaking-list-card">
          <div className="matchmaking-card-heading"><div><span className="matchmaking-step">03</span><div><h2>Мои приглашения</h2><p>Последние отправленные матчи</p></div></div><Send size={19} /></div>
          {recentOutgoing.length ? recentOutgoing.map((item) => (
            <article className="matchmaking-invitation" key={item.id}>
              <Avatar username={item.user.username} url={item.user.avatar_url} />
              <div className="matchmaking-player-copy"><strong>{item.user.username}</strong><small>{invitationLabel(item.status)}</small></div>
              {item.status === 'PENDING' ? <Button variant="secondary" loading={workingId === item.id} onClick={() => void cancelInvitation(item)}>Отменить</Button>
                : activeStatuses.includes(item.status) ? <Button onClick={() => navigate(`/battles/${item.battle_id}`)}>Открыть <ArrowRight size={14} /></Button>
                : <span className="matchmaking-muted-status">{invitationLabel(item.status)}</span>}
            </article>
          )) : <EmptyState icon={UserRound} title="Пока пусто" description="Отправленные приглашения и их статусы появятся здесь." />}
        </section>
      </div>
      <div className="matchmaking-note"><Swords size={17} /><p><strong>Приватный матч.</strong> В комнате находятся только два участника. Камера включается отдельно, видео не записывается.</p></div>
    </div>
  );
}
