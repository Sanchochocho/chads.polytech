import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { Alert, Button, Field } from '../components/ui';
import { errorMessage } from '../lib/api';
export function LoginPage() {
  const { login } = useAuth(); const navigate = useNavigate();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [show, setShow] = useState(false); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) { event.preventDefault(); setError(''); setBusy(true); try { await login(email, password); navigate('/'); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); } }
  return <div className="auth-page"><div className="auth-aside"><div className="eyebrow">WELCOME BACK / PLAYER</div><h1>THE NEXT<br /><span>ROUND</span><br />STARTS HERE.</h1><p>Вернись на арену. Твой рейтинг ждёт.</p><div className="auth-aside-bottom"><ShieldCheck size={17} /> Сессии защищены. Пароли не хранятся в открытом виде.</div></div><div className="auth-form-wrap"><div className="form-heading"><div className="eyebrow">ACCOUNT ACCESS / 01</div><h2>С возвращением</h2><p>Войди, чтобы продолжить соревнование.</p></div><form onSubmit={submit} className="auth-form">{error && <Alert>{error}</Alert>}<Field label="Email" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /><label className="field"><span>Пароль</span><div className="password-field"><input type={show ? 'text' : 'password'} placeholder="Введите пароль" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /><button type="button" className="password-toggle" onClick={() => setShow(!show)} aria-label={show ? 'Скрыть пароль' : 'Показать пароль'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label><Button type="submit" block loading={busy}>Войти в аккаунт <ArrowRight size={16} /></Button></form><div className="auth-bottom">Ещё нет аккаунта? <Link to="/register">Создать профиль</Link></div></div></div>;
}
