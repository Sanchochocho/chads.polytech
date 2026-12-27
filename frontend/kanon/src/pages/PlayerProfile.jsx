import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import PlayerModel from "../components/PlayerModel.jsx";
import PlayerPhoto from "../components/PlayerPhoto.jsx";
import Stats from "../components/Stats.jsx";
import { getPlayer } from "../api/index.js";

// Профиль другого участника
export default function PlayerProfile({ user, sendInvite }) {
  const { nick } = useParams(); // ник из адреса: /profile/kairat_k
  const [player, setPlayer] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let closed = false; // пока ждали ответ, могли открыть другой профиль
    setPlayer(null);
    setError("");
    getPlayer(nick).then(
      (found) => !closed && setPlayer(found),
      (loadError) => !closed && setError(loadError.status === 404 ? `Участник «${nick}» не найден.` : loadError.message)
    );
    return () => (closed = true);
  }, [nick]);

  if (!player) {
    return (
      <section className="page container">
        <h1>Профиль</h1>
        <div className="card">
          <p>{error || "Загружаем…"}</p>
          <div className="buttons card-buttons">
            <Link className="button" to="/leaders">К лидерборду</Link>
          </div>
        </div>
      </section>
    );
  }

  const inTop10 = player.place <= 10;

  return (
    <section className="page container">
      <p><Link className="gray" to="/leaders">Назад к лидерборду</Link></p>

      <div className="profile-hero">
        <div className="profile-hero-text">
          <p className="gray">Место {player.place}{inTop10 && " · топ-10"}</p>
          <h1>{player.nick}</h1>
          {player.group && <p className="gray">Группа {player.group}</p>}
          {user?.id === player.id ? (
            <Link className="button" to="/profile">Это вы: открыть свой профиль</Link>
          ) : (
            <button className="button blue" onClick={() => sendInvite(player)}>Пригласить на дуэль</button>
          )}
        </div>
        <div className="profile-face">
          <div className="big-place" aria-hidden="true">{String(player.place).padStart(2, "0")}</div>
          {player.model ? <PlayerModel player={player} /> : <PlayerPhoto player={player} />}
        </div>
      </div>

      <div className="card">
        <h2>Статистика</h2>
        <Stats player={player} />
      </div>

      <div className="card profile-model">
        <h2>3D-модель</h2>
        {player.model ? (
          <>
            <p className="gray">Модель участника показывается в карусели лидерборда.</p>
            <Link className="button" to={`/leaders/${player.nick}`}>Показать в лидерборде</Link>
          </>
        ) : (
          <p className="gray">{inTop10 ? "Участник пока не опубликовал модель." : "3D-модель доступна только участникам топ-10."}</p>
        )}
      </div>
    </section>
  );
}
