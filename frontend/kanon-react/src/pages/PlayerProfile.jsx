import { Link, useParams } from "react-router-dom";
import PlayerPhoto from "../components/PlayerPhoto.jsx";
import Stats from "../components/Stats.jsx";

// Профиль другого участника
export default function PlayerProfile({ players, sendInvite }) {
  const { nick } = useParams(); // ник из адреса: /profile/kairat_k
  const player = players.find((item) => item.nick === nick);

  if (!player) {
    return (
      <section className="page container">
        <h1>Профиль</h1>
        <div className="card">
          <p>Участник «{nick}» не найден.</p>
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

      <div className="profile-top">
        <div className="big-photo"><PlayerPhoto player={player} /></div>
        <div>
          <h1>{player.nick}</h1>
          <p className="gray">
            Группа {player.group} · место {player.place} из {players.length}
            {inTop10 && " · топ-10"}
          </p>
        </div>
        <button className="button white" onClick={() => sendInvite(player.nick)}>Пригласить на дуэль</button>
      </div>

      <div className="card">
        <h2>Статистика</h2>
        <Stats elo={player.elo} wins={player.wins} losses={player.losses} draws={player.draws} />
      </div>

      <div className="card profile-model">
        <h2>3D-модель</h2>
        {inTop10 ? (
          <>
            <p className="gray">Модель участника показывается в карусели лидерборда.</p>
            <Link className="button" to={`/leaders/${player.nick}`}>Показать в лидерборде</Link>
          </>
        ) : (
          <p className="gray">3D-модель доступна только участникам топ-10.</p>
        )}
      </div>
    </section>
  );
}
