import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Bust from "../components/Bust.jsx";
import DuelFeed from "../components/DuelFeed.jsx";
import PlayerPhoto from "../components/PlayerPhoto.jsx";
import Reviews from "../components/Reviews.jsx";
import { getPlayers, getStats } from "../api/index.js";

export default function Home({ user, duels, openDialog, showMessage }) {
  const [players, setPlayers] = useState([]); // первые участники рейтинга
  const [stats, setStats] = useState(null); // общие цифры: участники, дуэли, онлайн

  useEffect(() => {
    getPlayers(0, 10).then((data) => setPlayers(data.players)).catch(() => {});
  }, []);

  // Каждые 15 секунд обновляем цифры
  useEffect(() => {
    const load = () => getStats().then(setStats).catch(() => {});
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [user?.id]);

  const leader = players[0];
  const waitingInvites = duels.filter(
    (duel) =>
      duel.status === "PENDING" &&
      Date.parse(duel.inviteExpiresAt) > Date.now() &&
      duel.participants.some((item) => item.userId === user?.id && item.role === "opponent")
  );

  return (
    <section className="page">
      <div className="hero">
        <Bust />
        <div className="hero-text">
          <h1>Лицом к лицу</h1>
          <p>Дуэль один на один. Две камеры, 4 секунды скана. У кого выше Face Score, тот забирает Elo.</p>
          <div className="buttons">
            <Link className="button blue" to="/duel">Начать дуэль</Link>
            <Link className="button" to="/leaders">Найти соперника</Link>
          </div>
          <p className="online">
            <i className="blue-dot"></i>
            <span><b>{stats?.online ?? 0}</b> в сети сейчас</span>
          </p>
        </div>
      </div>

      <DuelFeed players={players} />

      <div className="container home-container">
        <h2 className="section-title">Как проходит дуэль</h2>
        <ol className="how-it-works">
          <li>
            <Link to="/duel">
              <b>Проверка камеры</b>
              <span className="gray">Включите камеру на странице дуэли и поймайте ровный свет.</span>
            </Link>
          </li>
          <li>
            <Link to="/duel">
              <b>Скан за 4 секунды</b>
              <span className="gray">40 кадров, нужно минимум 24 валидных.</span>
            </Link>
          </li>
          <li>
            <Link to="/leaders">
              <b>Место в рейтинге</b>
              <span className="gray">Побеждайте, набирайте Elo и попадайте в топ-10.</span>
            </Link>
          </li>
        </ol>

        <div className="home-columns">
          <div className="top5">
            <h2 className="section-title">Лидеры сезона</h2>
            <ol>
              {players.slice(0, 5).map((player) => (
                <li key={player.id}>
                  <Link to={`/profile/${player.nick}`}>
                    <span className="place">{player.place}</span>
                    <span className="small-photo"><PlayerPhoto player={player} /></span>
                    <b>{player.nick}</b>
                    <span>{player.elo} Elo</span>
                  </Link>
                </li>
              ))}
            </ol>
            {leader && (
              <p className="gray">
                Сейчас первое место у {leader.nick} ({leader.elo} Elo).
              </p>
            )}
            <Link className="button" to="/leaders">Весь лидерборд</Link>
          </div>

          <div className="home-profile">
            <h2 className="section-title">Ваш профиль</h2>
            {user ? (
              <p>Вы вошли как {user.nick}. Elo {user.elo}, приглашений ждёт: {waitingInvites.length}.</p>
            ) : (
              <p>Войдите, чтобы видеть статистику, приглашения и результаты дуэлей.</p>
            )}
            <Link className="button" to="/profile">Открыть профиль</Link>
          </div>
        </div>

        <div className="stats home-stats">
          <div><b>{stats?.players ?? 0}</b>участников</div>
          <div><b>{stats?.battles ?? 0}</b>дуэлей проведено</div>
          <div><b>{stats?.bestElo ?? 0}</b>лучший Elo</div>
          <div><b>4 с</b>длится скан</div>
        </div>

        <Reviews user={user} openDialog={openDialog} showMessage={showMessage} />
      </div>
    </section>
  );
}
