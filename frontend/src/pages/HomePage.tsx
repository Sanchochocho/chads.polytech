import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, Camera, Crown, MoveUpRight, Orbit, ShieldCheck, Swords, Trophy, Users, Zap } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { Button } from '../components/ui';

const features = [
  { icon: Camera, no: '01', title: 'Приватная камера', text: 'Только ты и соперник. Видео соединяется напрямую между браузерами.' },
  { icon: ShieldCheck, no: '02', title: 'Только по согласию', text: 'AI выключен по умолчанию. Оба участника решают отдельно.' },
  { icon: Orbit, no: '03', title: 'Рейтинг с характером', text: 'Elo-рейтинг и вращаемые 3D-аватары лучших игроков.' },
];
export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  return <div className="home-page">
    <section className="hero-section">
      <div className="hero-copy">
        <div className="hero-kicker"><span className="pulse-dot" /> YOUR LOOK. YOUR RANK. YOUR RULES.</div>
        <h1>FACE YOUR<br /><span>RIVAL.</span></h1>
        <p className="hero-lead">Приватный видеобатл в реальном времени. Вызови соперника, встреться лицом к лицу и поднимайся в рейтинге.</p>
        <div className="hero-actions"><Button onClick={() => navigate(user ? '/battles/new' : '/register')}>Начать батл <ArrowRight size={17} /></Button><Link to="/leaderboard" className="text-link">Смотреть рейтинг <ArrowDownRight size={15} /></Link></div>
        <div className="hero-micro-stats"><div><strong>1v1</strong><span>только приватно</span></div><div><strong>1000</strong><span>стартовый Elo</span></div><div><strong>0</strong><span>записанных видео</span></div></div>
      </div>
      <div className="hero-art" aria-label="Визуальная композиция Mogg Battle">
        <div className="art-grid"></div><div className="art-orbit orbit-one"></div><div className="art-orbit orbit-two"></div>
        <div className="hero-card hero-card-left"><span className="mini-label">CHALLENGER / 01</span><div className="hero-portrait portrait-violet"><div className="portrait-head"></div><div className="portrait-body"></div><div className="portrait-glow"></div></div><div className="hero-player"><span>YOU</span><strong>{user?.username ?? 'unknown.exe'}</strong></div><div className="hero-card-rating">{user?.rating ?? 1000}<small> ELO</small></div></div>
        <div className="hero-card hero-card-right"><span className="mini-label">OPPONENT / 02</span><div className="hero-portrait portrait-green"><div className="portrait-head"></div><div className="portrait-body"></div><div className="portrait-glow"></div></div><div className="hero-player"><span>RIVAL</span><strong>next_rank</strong></div><div className="hero-card-rating">?</div></div>
        <div className="versus-badge">VS</div><div className="match-tag"><span className="pulse-dot"></span> MATCH READY</div><div className="floating-rating"><Trophy size={15} /><span>TOP 10</span><strong>3D PLAYER MODELS</strong></div>
        <div className="art-index">MB / 001<br />ASTANA, KZ</div>
      </div>
      <div className="hero-bottomline"><span>01 / COMPETE</span><span>02 / EVALUATE BY CONSENT</span><span>03 / CLIMB THE RANKS</span><MoveUpRight size={18} /></div>
    </section>
    <section className="features-section">
      <div className="section-title-row"><div><div className="eyebrow">WHY MOGG BATTLE</div><h2>REAL PLAYERS.<br /><span>REAL-TIME.</span></h2></div><p>Минимум шума. Максимум соперничества. Весь опыт — в одном приватном пространстве.</p></div>
      <div className="feature-grid">{features.map((feature) => <article className="feature-card" key={feature.no}><div className="feature-top"><span>{feature.no} /</span><feature.icon size={19} /></div><h3>{feature.title}</h3><p>{feature.text}</p><div className="feature-line"></div></article>)}</div>
    </section>
    <section className="cta-banner"><div className="cta-orb"><Swords size={31} /></div><div><div className="eyebrow">YOUR MOVE</div><h2>ГОТОВ ПРОВЕРИТЬ СВОЙ RANK?</h2><p>Найди соперника и начни приватный матч.</p></div><Button onClick={() => navigate(user ? '/battles/new' : '/register')}>Вызвать соперника <ArrowRight size={16} /></Button></section>
    <section className="safety-note"><span><ShieldCheck size={17} /> PRIVACY FIRST</span><p>Видеопоток не сохраняется. AI-анализ — необязательная развлекательная функция, доступная только совершеннолетним при отдельном согласии обоих участников.</p><Link to="/leaderboard">Открыть лидерборд <ArrowRight size={14} /></Link></section>
  </div>;
}
