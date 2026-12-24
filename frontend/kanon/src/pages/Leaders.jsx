import { useState } from "react";
import { useParams } from "react-router-dom";
import Carousel from "../components/Carousel.jsx";
import PlayerRow from "../components/PlayerRow.jsx";

export default function Leaders({ players, sendInvite }) {
  const { nick } = useParams(); // ник из адреса: /leaders/kairat_k
  const [search, setSearch] = useState("");

  const top10 = players.slice(0, 10);
  const startIndex = Math.max(0, top10.findIndex((player) => player.nick === nick));

  // Без поиска показываем места с 11-го, с поиском ищем среди всех
  const query = search.trim().toLowerCase();
  let list = players.slice(10);
  if (query) {
    list = players.filter(
      (player) => player.nick.toLowerCase().includes(query) || player.group.toLowerCase().includes(query)
    );
  }

  return (
    <section className="page container">
      <h1>Лидерборд</h1>
      <p className="gray">
        Топ-10 по Elo. Листайте свайпом, стрелками на клавиатуре или кнопками: список идёт по кругу.
      </p>

      {top10.length > 0 && <Carousel players={top10} startIndex={startIndex} />}

      <p className="gray model-note">
        Лица на моделях вымышленные. В MVP участник топ-10 загружает готовый GLB 2.0 (до 25 MiB) в профиле.
      </p>

      <div className="card">
        <div className="list-top">
          <h2>{query ? `Результаты поиска: ${list.length}` : "Остальные участники"}</h2>
          <input
            type="search"
            placeholder="Поиск по нику или группе"
            aria-label="Поиск участника"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <p className="gray">
          Места с 11-го. Поиск идёт по всем участникам, включая топ-10. Приглашение действует 60 секунд.
        </p>

        <div className="player-list">
          {list.map((player) => (
            <PlayerRow key={player.nick} player={player} sendInvite={sendInvite} />
          ))}
          {query && list.length === 0 && <p className="gray">Никого не нашли. Проверьте никнейм.</p>}
        </div>
      </div>
    </section>
  );
}
