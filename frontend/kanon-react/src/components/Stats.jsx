// Блок статистики в профиле
export default function Stats({ elo, wins, losses, draws }) {
  const total = wins + losses + draws;
  const winrate = total > 0 ? Math.round((wins / total) * 100) + "%" : "—";

  return (
    <div className="stats profile-stats">
      <div><b>{elo}</b>Elo</div>
      <div><b>{total}</b>дуэлей</div>
      <div><b>{wins}</b>побед</div>
      <div><b>{losses}</b>поражений</div>
      <div><b>{draws}</b>ничьих</div>
      <div><b>{winrate}</b>винрейт</div>
    </div>
  );
}
