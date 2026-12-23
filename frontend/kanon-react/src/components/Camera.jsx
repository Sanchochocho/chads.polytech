import Silhouette from "./Silhouette.jsx";

// Окно одной камеры.
// result: "" - ничего, "win", "lose" или "draw"
export default function Camera({ name, video, scanning, score, result }) {
  const resultText = { win: "WINNER", lose: "LOSER", draw: "DRAW" };

  return (
    <div className={`camera ${result}`}>
      <span className="camera-name">{name}</span>
      {video ? video : <Silhouette className="camera-person" />}
      {scanning && <i className="scan-line"></i>}
      {score !== null && !result && <b className="camera-score">{score}</b>}
      {result && <b className="camera-result">{resultText[result]}</b>}
    </div>
  );
}
