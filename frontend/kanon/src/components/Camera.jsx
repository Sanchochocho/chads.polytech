import Silhouette from "./Silhouette.jsx";

// Окно одной камеры.
// video: тег <video> или ничего (тогда виден силуэт)
// guide: показать овал, в который нужно поместить лицо
// result: "" - ничего, "win", "lose" или "draw"
export default function Camera({ name, video, scanning, guide, score = null, result = "" }) {
  const resultText = { win: "WINNER", lose: "LOSER", draw: "DRAW" };

  return (
    <div className={`camera ${result}`}>
      <span className="camera-name">{name}</span>
      {video ? video : <Silhouette className="camera-person" />}
      {guide && video && <i className="face-guide"></i>}
      {scanning && <i className="scan-line"></i>}
      {score !== null && !result && <b className="camera-score">{score}</b>}
      {result && <b className="camera-result">{resultText[result]}</b>}
    </div>
  );
}
