import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer>
      <div className="footer-links">
        <Link to="/">Главная</Link>
        <Link to="/duel">Дуэль</Link>
        <Link to="/leaders">Лидерборд</Link>
        <Link to="/profile">Профиль</Link>
      </div>
      Видео и кадры не сохраняются на сервере, геометрия лица считается локально в браузере. KANON, курсовой проект,
      geom-v1.0, score-v1.0 (mock), elo-v1.0.
      <br />
      Статуя на главной: «Пенелопа», римская копия I века с греческого оригинала V века до н. э., Музеи Ватикана.
      Скан: <a href="https://threedscans.com/">Three D Scans</a>, модель упрощена и обрезана. Люди в
      лидерборде собраны из форм и текстур MakeHuman (CC0).
    </footer>
  );
}
