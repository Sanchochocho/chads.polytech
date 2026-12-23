import { Link } from "react-router-dom";
import PlayerPhoto from "./PlayerPhoto.jsx";

// Одна строка в списке участников
export default function PlayerRow({ player, sendInvite }) {
  return (
    <div className="row player-row">
      <span className="place">{player.place}</span>
      <span className="small-photo">
        <PlayerPhoto player={player} />
      </span>
      <span className="player-info">
        <Link to={`/profile/${player.nick}`}>{player.nick}</Link>
        <br />
        <span className="gray">
          {player.elo} Elo · группа {player.group} · {player.wins}/{player.losses}/{player.draws}
        </span>
      </span>
      <span className="buttons">
        <Link className="button" to={`/profile/${player.nick}`}>Профиль</Link>
        <button className="button white" onClick={() => sendInvite(player.nick)}>На дуэль</button>
      </span>
    </div>
  );
}
