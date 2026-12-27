import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Carousel from "../components/Carousel.jsx";
import PlayerRow from "../components/PlayerRow.jsx";
import { getPlayers, searchPlayers } from "../api/index.js";

export default function Leaders({ user, sendInvite }) {
  const { nick } = useParams(); // ник из адреса: /leaders/kairat_k
  const [players, setPlayers] = useState([]);
  const [total, setTotal] = useState(0); // сколько всего участников
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [found, setFound] = useState(null); // результаты поиска, null - поиска нет

  // Загружаем следующие 50 участников. При открытии страницы это первые 50.
  async function loadMore() {
    setLoading(true);
    try {
      const data = await getPlayers(players.length);
      setPlayers((list) => [...list, ...data.players.filter((player) => !list.some((item) => item.id === player.id))]);
      setTotal(data.total);
      setError("");
    } catch (loadError) {
      setError(loadError.message);
    }
    setLoading(false);
  }
  useEffect(() => {
    loadMore();
  }, []);

  // Ищет сервер. Ждём 0,3 секунды после последней буквы, чтобы не отправлять запрос на каждую.
  const query = search.trim();
  useEffect(() => {
    if (!query || !user) {
      setFound(null);
      return;
    }
    let closed = false; // уже набрали другой текст, этот ответ не нужен
    const timer = setTimeout(() => {
      searchPlayers(query).then(
        (list) => !closed && setFound(list),
        (searchError) => !closed && setError(searchError.message)
      );
    }, 300);
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [query, user?.id]);

  const top10 = players.slice(0, 10);
  const startIndex = Math.max(0, top10.findIndex((player) => player.nick === nick));
  const list = found ?? players.slice(10); // без поиска показываем места с 11-го

  return (
    <section className="page container">
      <h1>Лидерборд</h1>
      <p className="gray">
        Топ-10 по Elo. Листайте свайпом, стрелками на клавиатуре или кнопками: список идёт по кругу.
      </p>
      {error && <p className="error" role="alert">{error}</p>}

      {top10.length > 0 && <Carousel players={top10} startIndex={startIndex} />}
      {!loading && !error && players.length === 0 && <p>Участников пока нет. Зарегистрируйтесь первым.</p>}

      <div className="card leaders-list">
        <div className="list-top">
          <h2>{found ? `Результаты поиска: ${found.length}` : "Остальные участники"}</h2>
          <input
            type="search"
            placeholder={user ? "Поиск по нику или группе" : "Войдите, чтобы искать"}
            aria-label="Поиск участника"
            maxLength="64"
            disabled={!user}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <p className="gray">
          Места с 11-го. Поиск идёт по всем участникам, включая топ-10. Приглашение действует 60 секунд.
        </p>

        <div className="player-list">
          {list.map((player) => (
            <PlayerRow key={player.id} player={player} isMe={player.id === user?.id} sendInvite={sendInvite} />
          ))}
          {found?.length === 0 && <p className="gray">Никого не нашли. Проверьте никнейм.</p>}
        </div>
        {!found && players.length > 0 && players.length < total && (
          <button className="button" onClick={loadMore} disabled={loading}>Показать ещё</button>
        )}
      </div>
    </section>
  );
}
