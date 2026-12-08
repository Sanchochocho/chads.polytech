import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { TERMINAL_STATUSES, type BattleDto } from '@mogg/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { getSocket } from '../socket';

export const STATUS_RU: Record<string, string> = {
  PENDING: 'Ожидает ответа', ACCEPTED: 'Принято', DECLINED: 'Отклонено', EXPIRED: 'Истекло',
  CONNECTING: 'Подключение', ACTIVE: 'Видеосвязь', RECONNECTING: 'Переподключение', SCANNING: 'Сканирование',
  EVALUATING: 'Расчёт', COMPLETED: 'Завершён', COMPLETED_UNRANKED: 'Завершён без рейтинга',
  CONNECT_FAILED: 'Не удалось подключиться', CAMERA_ERROR: 'Ошибка камеры', NO_VALID_SCAN: 'Нет валидного скана',
  ABORTED: 'Прерван', FAILED_PROCESSING: 'Ошибка обработки',
};

function useNow(ms = 500) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

export function InvitationsPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'outgoing' ? 'outgoing' : 'incoming';
  const [items, setItems] = useState<BattleDto[]>([]);
  const [error, setError] = useState('');
  const now = useNow();

  useEffect(() => {
    api(`/battles?box=${tab}`).then((r) => setItems(r.items)).catch((e) => setError(e.message));
  }, [tab]);

  useEffect(() => {
    const s = getSocket();
    const upsert = (b: BattleDto) => {
      const mine = b.participants.find((p) => p.userId === user!.id);
      if ((tab === 'incoming') !== (mine?.role === 'opponent')) return;
      setItems((list) => [b, ...list.filter((x) => x.id !== b.id)].sort((a, c) => c.createdAt.localeCompare(a.createdAt)));
      // Отправитель автоматически переходит в комнату, когда приглашение принято
      if (mine?.role === 'challenger' && b.status === 'CONNECTING' && tab === 'outgoing') nav(`/battles/${b.id}`);
    };
    s.on('battle:update', upsert);
    return () => void s.off('battle:update', upsert);
  }, [tab, user?.id]);

  const act = async (b: BattleDto, action: 'accept' | 'decline' | 'cancel') => {
    setError('');
    try {
      const r = await api(`/battles/${b.id}/${action}`, { method: 'POST' });
      if (action === 'accept' && r.battle.status === 'CONNECTING') nav(`/battles/${b.id}`);
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <>
      <h1>Приглашения</h1>
      <div className="tabs" role="tablist">
        <button className="btn" role="tab" aria-selected={tab === 'incoming'} onClick={() => setParams({ tab: 'incoming' })}>Входящие</button>
        <button className="btn" role="tab" aria-selected={tab === 'outgoing'} onClick={() => setParams({ tab: 'outgoing' })}>Исходящие</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="grid">
        {items.length === 0 && <p className="muted">Приглашений нет.</p>}
        {items.map((b) => {
          const other = b.participants.find((p) => p.userId !== user!.id)!;
          const left = Math.max(0, Math.ceil((Date.parse(b.inviteExpiresAt) - now) / 1000));
          const pending = b.status === 'PENDING' && left > 0;
          const live = !TERMINAL_STATUSES.has(b.status) && b.status !== 'PENDING';
          return (
            <div key={b.id} className="card row">
              <span>{tab === 'incoming' ? 'От' : 'Кому'}: <Link to={`/u/${other.username}`}><b>{other.username}</b></Link></span>
              <span className={`badge ${b.status}`}>{pending || b.status !== 'PENDING' ? STATUS_RU[b.status] : STATUS_RU.EXPIRED}</span>
              {pending && <span className="muted" aria-live="polite">осталось {left} с</span>}
              <div className="spacer" />
              {pending && tab === 'incoming' && (
                <>
                  <button className="btn success" onClick={() => act(b, 'accept')}>Принять</button>
                  <button className="btn danger" onClick={() => act(b, 'decline')}>Отклонить</button>
                </>
              )}
              {pending && tab === 'outgoing' && <button className="btn" onClick={() => act(b, 'cancel')}>Отменить</button>}
              {live && <Link className="btn primary" to={`/battles/${b.id}`}>В комнату</Link>}
              {TERMINAL_STATUSES.has(b.status) && !['DECLINED', 'EXPIRED'].includes(b.status) && (
                <Link className="btn" to={`/battles/${b.id}/result`}>Результат</Link>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
