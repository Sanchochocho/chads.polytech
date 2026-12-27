function PlayerList({ players }) {
  return (
    <ul>
      {players.map((player) => (
        <li key={player.id}>
          <span>{player.place}</span>
          <span className="winner">{player.nick} <b>{player.elo}</b></span>
        </li>
      ))}
    </ul>
  );
}

// Бегущая строка с лидерами. Сами дуэли приватные, поэтому их результаты здесь не показываем.
// Список стоит два раза подряд, чтобы лента шла без разрыва.
export default function DuelFeed({ players }) {
  if (players.length === 0) return null;

  // Мало участников: повторяем их, чтобы заполнить всю ширину экрана
  const copies = Math.ceil(12 / players.length);
  const items = Array.from({ length: copies }, (_, copy) =>
    players.map((player) => ({ ...player, id: `${copy}-${player.id}` }))
  ).flat();

  return (
    <div className="feed" aria-hidden="true">
      <PlayerList players={items} />
      <PlayerList players={items} />
    </div>
  );
}
