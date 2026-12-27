import { useState } from "react";
import { Link } from "react-router-dom";
import { isLive, isOver, statusText } from "../battle/texts.js";
import { getOpponent } from "../hooks/useDuels.js";
import { secondsLeft, useNow } from "../hooks/useNow.js";

export default function Invites({ user, duels, answerInvite }) {
  const [tab, setTab] = useState("incoming");
  const now = useNow();

  const myRole = tab === "incoming" ? "opponent" : "challenger";
  const list = duels.filter((duel) => duel.participants.some((item) => item.userId === user.id && item.role === myRole));

  return (
    <div className="card">
      <h2>Приглашения на дуэль</h2>
      <div className="tabs">
        <button className={tab === "incoming" ? "button blue" : "button"} onClick={() => setTab("incoming")}>
          Входящие
        </button>
        <button className={tab === "outgoing" ? "button blue" : "button"} onClick={() => setTab("outgoing")}>
          Исходящие
        </button>
      </div>

      {list.length === 0 && <p className="gray">Здесь пока пусто.</p>}

      <div className="invite-list">
        {list.map((duel) => {
          const nick = getOpponent(duel, user.id).username;
          const seconds = secondsLeft(duel.inviteExpiresAt, now);
          const isWaiting = duel.status === "PENDING" && seconds > 0;
          const status = duel.status === "PENDING" && !isWaiting ? "EXPIRED" : duel.status;
          const wasPlayed = isOver(duel) && !["DECLINED", "EXPIRED"].includes(status);

          return (
            <div className="row" key={duel.id}>
              <span>
                <Link to={`/profile/${nick}`}>{nick}</Link>
                <br />
                <span className="gray">
                  {statusText(status)}
                  {isWaiting && `, осталось ${seconds} с`}
                </span>
              </span>
              <span className="buttons">
                {isWaiting && tab === "incoming" && (
                  <>
                    <button className="button blue" onClick={() => answerInvite(duel, "accept")}>Принять</button>
                    <button className="button" onClick={() => answerInvite(duel, "decline")}>Отклонить</button>
                  </>
                )}
                {isWaiting && tab === "outgoing" && (
                  <button className="button" onClick={() => answerInvite(duel, "cancel")}>Отменить</button>
                )}
                {isLive(duel) && <Link className="button blue" to={`/duel/${duel.id}`}>Вернуться</Link>}
                {wasPlayed && <Link className="button" to={`/duel/${duel.id}`}>Результат</Link>}
              </span>
            </div>
          );
        })}
      </div>

      <p className="gray">
        Новых соперников ищите в <Link to="/leaders">лидерборде</Link>.
      </p>
    </div>
  );
}
