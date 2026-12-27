import { useRef, useState } from "react";
import PlayerPhoto from "./PlayerPhoto.jsx";
import PlayerModel from "./PlayerModel.jsx";

// Карусель топ-10. Список идёт по кругу.
export default function Carousel({ players, startIndex }) {
  const [selected, setCurrent] = useState(startIndex); // номер карточки в центре
  const touchStart = useRef(0); // где начали свайп

  const count = players.length;
  const current = Math.min(selected, count - 1); // список мог стать короче после обновления
  const step = window.innerWidth < 700 ? 150 : 250; // расстояние между карточками

  function next() {
    setCurrent((current + 1) % count);
  }

  function previous() {
    setCurrent((current - 1 + count) % count);
  }

  function handleKey(event) {
    if (event.key === "ArrowLeft") previous();
    if (event.key === "ArrowRight") next();
  }

  function handleSwipeEnd(event) {
    const distance = event.clientX - touchStart.current;
    if (distance > 40) previous();
    if (distance < -40) next();
  }

  // На сколько карточек эта карточка левее (минус) или правее (плюс) центра
  function getOffset(index) {
    let offset = index - current;
    if (offset > count / 2) offset = offset - count;
    if (offset < -count / 2) offset = offset + count;
    return offset;
  }

  function getStyle(offset) {
    const distance = Math.abs(offset);
    const scale = distance === 0 ? 1 : 0.84;
    let opacity = 1;
    if (distance > 0) opacity = 0.55;
    if (distance > 2) opacity = 0;

    return {
      transform: `translateX(calc(-50% + ${offset * step}px)) scale(${scale})`,
      opacity: opacity,
      zIndex: 10 - distance,
      pointerEvents: distance > 2 ? "none" : "auto",
    };
  }

  return (
    <>
      <div
        className="carousel"
        tabIndex="0"
        aria-label="Топ-10 участников"
        onKeyDown={handleKey}
        onPointerDown={(event) => (touchStart.current = event.clientX)}
        onPointerUp={handleSwipeEnd}
      >
        <div className="big-place" aria-hidden="true">{String(players[current].place).padStart(2, "0")}</div>

        {players.map((player, index) => {
          const isCurrent = index === current;

          return (
            <article
              key={player.id}
              className={isCurrent ? "player-card current" : "player-card"}
              style={getStyle(getOffset(index))}
              onClick={() => setCurrent(index)}
            >
              <div className="card-photo">
                {isCurrent && player.model ? <PlayerModel player={player} /> : <PlayerPhoto player={player} />}
              </div>
              <h3>{player.nick}</h3>
              <p>{player.elo} Elo</p>
              <p className="gray">
                {player.wins} побед, {player.losses} поражений, {player.draws} ничьих
              </p>
              {player.group && <p className="gray">Группа {player.group}</p>}
            </article>
          );
        })}
      </div>

      <div className="carousel-buttons">
        <button className="button" onClick={previous} aria-label="Предыдущий">
          <svg viewBox="0 0 20 20"><path d="M13 2 4 10l9 8v-5l-4-3 4-3z" /></svg>
        </button>
        <span className="gray" role="status">
          Место {current + 1} из {count}: {players[current].nick}
        </span>
        <button className="button" onClick={next} aria-label="Следующий">
          <svg viewBox="0 0 20 20"><path d="m7 2 9 8-9 8v-5l4-3-4-3z" /></svg>
        </button>
      </div>
    </>
  );
}
