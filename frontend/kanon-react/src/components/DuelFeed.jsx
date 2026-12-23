import { lastDuels } from "../data/fake.js";

function DuelList() {
  return (
    <ul>
      {lastDuels.map((duel, index) => (
        <li key={index}>
          <span className={duel.score1 > duel.score2 ? "winner" : ""}>{duel.nick1} <b>{duel.score1}</b></span>
          <span className={duel.score2 > duel.score1 ? "winner" : ""}>{duel.nick2} <b>{duel.score2}</b></span>
        </li>
      ))}
    </ul>
  );
}

// Бегущая строка. Список стоит два раза подряд, чтобы лента шла без разрыва.
export default function DuelFeed() {
  return (
    <div className="feed">
      <DuelList />
      <DuelList />
    </div>
  );
}
