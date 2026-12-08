import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';

export function RegisterPage() {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ username: '', email: '', password: '', group: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^[A-Za-z0-9_]{3,24}$/.test(f.username)) return setError('Никнейм: 3–24 символа, латиница, цифры и _');
    if (f.password.length < 8) return setError('Пароль не короче 8 символов');
    setBusy(true);
    try {
      const r = await api('/auth/register', { method: 'POST', body: { ...f, group: f.group || undefined } });
      setUser(r.user);
      nav('/leaderboard', { replace: true });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ maxWidth: 440 }}>
      <h1>Регистрация</h1>
      <form className="stack" onSubmit={submit} noValidate>
        <label>Никнейм<input type="text" required value={f.username} onChange={set('username')} autoComplete="username" />
          <span className="hint">3–24 символа: латинские буквы, цифры, _</span></label>
        <label>Email<input type="email" required value={f.email} onChange={set('email')} autoComplete="email" /></label>
        <label>Пароль<input type="password" required value={f.password} onChange={set('password')} autoComplete="new-password" />
          <span className="hint">Не короче 8 символов</span></label>
        <label>Группа<input type="text" value={f.group} onChange={set('group')} maxLength={64} />
          <span className="hint">Необязательно; можно скрыть в профиле</span></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>Создать аккаунт</button>
      </form>
      <p className="muted">Уже есть аккаунт? <Link to="/login">Войти</Link></p>
    </div>
  );
}
