import type { ReactNode } from 'react';
import { LoaderCircle, type LucideIcon } from 'lucide-react';

export function Button({ children, variant = 'primary', className = '', loading = false, block = false, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; loading?: boolean; block?: boolean }) {
  return <button className={`button button-${variant} ${block ? 'button-block' : ''} ${className}`} disabled={props.disabled || loading} {...props}>{loading ? <LoaderCircle className="spin" size={17} /> : children}</button>;
}
export function Field({ label, hint, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return <label className="field"><span>{label}</span><input {...props} />{hint && <small>{hint}</small>}</label>;
}
export function PageHeader({ eyebrow, title, subtitle, action }: { eyebrow?: string; title: string; subtitle?: string; action?: ReactNode }) {
  return <div className="page-header"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action && <div className="page-header-action">{action}</div>}</div>;
}
export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={24} /></div><h3>{title}</h3><p>{description}</p>{action}</div>;
}
export function LoadingScreen() { return <div className="loading-screen"><div className="brand-mark">M</div><LoaderCircle className="spin" size={22} /><span>Загружаем Mogg Battle…</span></div>; }
export function Alert({ children, type = 'error' }: { children: ReactNode; type?: 'error' | 'success' | 'info' }) { return <div className={`alert alert-${type}`}>{children}</div>; }
export function Avatar({ username, url, size = 'md' }: { username: string; url?: string | null; size?: 'sm' | 'md' | 'lg' }) {
  return <div className={`avatar avatar-${size}`}>{url ? <img src={url} alt={`Аватар ${username}`} onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : <span>{username.slice(0, 2).toUpperCase()}</span>}</div>;
}
