import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export default function Invites({ incoming, outgoing, answerInvite }) {
  const [tab, setTab] = useState("incoming");
  const [now, setNow] = useState(Date.now());

  // Каждую секунду обновляем время, чтобы шёл обратный отсчёт
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const list = tab === "incoming" ? incoming : outgoing;

  return (
    <div className="card">
      <h2>Приглашения на дуэль</h2>
      <div className="tabs">
        <button className={tab === "incoming" ? "button white" : "button"} onClick={() => setTab("incoming")}>
          Входящие
        </button>
        <button className={tab === "outgoing" ? "button white" : "button"} onClick={() => setTab("outgoing")}>
          Исходящие
        </button>
      </div>

      {list.length === 0 && <p className="gray">Здесь пока пусто.</p>}

      {list.map((invite, index) => {
        const secondsLeft = Math.ceil((invite.expires - now) / 1000);
        const isActive = invite.status === "PENDING" && secondsLeft > 0;
        const status = invite.status === "PENDING" && !isActive ? "EXPIRED" : invite.status;

        return (
          <div className="row" key={index}>
            <span>
              <Link to={`/profile/${invite.nick}`}>{invite.nick}</Link>
              <br />
              <span className="gray">
                {status}
                {isActive && `, осталось ${secondsLeft} с`}
              </span>
            </span>
            {tab === "incoming" && isActive && (
              <span className="buttons">
                <button className="button white" onClick={() => answerInvite(invite, "ACCEPTED")}>Принять</button>
                <button className="button" onClick={() => answerInvite(invite, "DECLINED")}>Отклонить</button>
              </span>
            )}
          </div>
        );
      })}

      <p className="gray">
        Новых соперников ищите в <Link to="/leaders">лидерборде</Link>.
      </p>
    </div>
  );
}
