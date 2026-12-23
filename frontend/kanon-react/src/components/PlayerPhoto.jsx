import Silhouette from "./Silhouette.jsx";

// Фото участника, а если фото нет - силуэт
export default function PlayerPhoto({ player }) {
  if (player.photo) {
    return <img src={player.photo} alt="" draggable={false} />;
  }

  // пять оттенков серого, чтобы силуэты отличались: 40%, 45%, 50%, 55%, 60%
  const lightness = 40 + (player.place % 5) * 5;
  return <Silhouette color={`hsl(240, 2%, ${lightness}%)`} />;
}
