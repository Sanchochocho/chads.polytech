import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer>
      <div className="footer-links">
        <Link to="/">Главная</Link>
        <Link to="/duel">Лобби</Link>
        <Link to="/leaders">Лидерборд</Link>
        <Link to="/profile">Профиль</Link>
      </div>
      Видео и кадры не сохраняются на сервере, геометрия лица считается локально в браузере. KANON, курсовой проект,
      geom-v1.0, score-v1.0 (mock), elo-v1.0.
      <br />
      Бюст на главной: «Man wearing a wreath», I век, Ny Carlsberg Glyptotek. Скан:{" "}
      <a href="https://sketchfab.com/models/1cebca66989a48b091b027e24c561f4c">Geoffrey Marchal</a>,{" "}
      <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, модель упрощена и обрезана. Люди в
      лидерборде собраны из форм и текстур MakeHuman (CC0).
    </footer>
  );
}
