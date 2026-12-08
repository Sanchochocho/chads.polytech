import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, Clock3, Swords, X } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { api, errorMessage } from '../lib/api';
import { connectSocket } from '../lib/socket';
import { Avatar, Button } from './ui';

type IncomingInvitation = {
  id: string;
  battle_id: string;
  status: string;
  expires_at: string;
  created_at: string;
  user: { id: string; username: string; avatar_url: string | null; rating: number };
};

function formatRemaining(expiresAt: string, now: number) {
  const seconds = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export function InvitationNotifications() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [invitations, setInvitations] = useState<IncomingInvitation[]>([]);
  const [workingId, setWorkingId] = useState('');
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!user) {
      setInvitations([]);
      return;
    }
    try {
      const response = await api.get<{ invitations: IncomingInvitation[] }>('/battles/invitations/incoming');
      const currentTime = Date.now();
      setInvitations(response.data.invitations
        .filter((item) => item.status === 'PENDING' && new Date(item.expires_at).getTime() > currentTime)
        .sort((a, b) => new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime()));
      setError('');
    } catch (cause) {
      // Keep a transient notification visible during short network interruptions.
      setError(errorMessage(cause));
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user) {
      setInvitations([]);
      return;
    }
    const socket = connectSocket();
    const reload = () => { void refresh(); };
    socket.on('battle:invitation_received', reload);
    socket.on('battle:invitation_updated', reload);
    socket.on('connect', reload);
    void refresh();
    const poll = window.setInterval(reload, 4000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      socket.off('battle:invitation_received', reload);
      socket.off('battle:invitation_updated', reload);
      socket.off('connect', reload);
      window.clearInterval(poll);
      window.clearInterval(clock);
    };
  }, [user?.id, refresh]);

  async function respond(invitation: IncomingInvitation, action: 'accept' | 'decline') {
    setWorkingId(invitation.id);
    setError('');
    try {
      await api.post(`/battles/${invitation.battle_id}/${action}`);
      setInvitations((current) => current.filter((item) => item.id !== invitation.id));
      if (action === 'accept') navigate(`/battles/${invitation.battle_id}`);
      else void refresh();
    } catch (cause) {
      setError(errorMessage(cause));
      void refresh();
    } finally {
      setWorkingId('');
    }
  }

  if (!user || invitations.length === 0) return null;

  return (
    <aside className="invitation-toast-stack" aria-live="polite" aria-label="Входящие приглашения">
      {invitations.slice(0, 3).map((invitation) => {
        const expiresAt = new Date(invitation.expires_at).getTime();
        const createdAt = new Date(invitation.created_at).getTime();
        const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
        const lifetime = Math.max(1, expiresAt - createdAt);
        const progressPercent = Math.max(0, Math.min(100, ((expiresAt - now) / lifetime) * 100));
        return (
          <section className="invitation-toast" key={invitation.id}>
            <div className="invitation-toast-heading">
              <span className="invitation-toast-icon"><Swords size={17} /></span>
              <div><strong>Приглашение в батл</strong><small>Приватный матч один на один</small></div>
              <span className="invitation-toast-time"><Clock3 size={13} /> {formatRemaining(invitation.expires_at, now)}</span>
            </div>
            <div className="invitation-toast-user">
              <Avatar username={invitation.user.username} url={invitation.user.avatar_url} size="md" />
              <div><strong>{invitation.user.username}</strong><small>{invitation.user.rating} ELO · приглашает тебя</small></div>
            </div>
            <div className="invitation-toast-progress"><span style={{ width: `${progressPercent}%` }} /></div>
            {error && <p className="invitation-toast-error">{error}</p>}
            <div className="invitation-toast-actions">
              <Button block disabled={seconds === 0} loading={workingId === invitation.id} onClick={() => void respond(invitation, 'accept')}><Check size={15} /> Принять</Button>
              <Button block variant="secondary" disabled={workingId === invitation.id} onClick={() => void respond(invitation, 'decline')}><X size={15} /> Отклонить</Button>
            </div>
            {seconds === 0 && <small className="invitation-toast-expired"><Bell size={12} /> Срок приглашения истёк. Обновляем список…</small>}
          </section>
        );
      })}
    </aside>
  );
}
