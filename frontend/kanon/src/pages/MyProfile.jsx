import { Link } from "react-router-dom";
import Invites from "../components/Invites.jsx";
import Silhouette from "../components/Silhouette.jsx";
import Stats from "../components/Stats.jsx";

export default function MyProfile({ user, incoming, outgoing, answerInvite, openDialog }) {
  if (!user) {
    return (
      <section className="page container">
        <div className="profile-hero">
          <div className="profile-hero-text">
            <h1>Профиль</h1>
            <p className="gray">Войдите, чтобы увидеть свой профиль, статистику и приглашения.</p>
            <div className="buttons">
              <button className="button blue" onClick={() => openDialog("login")}>Войти</button>
              <button className="button" onClick={() => openDialog("register")}>Регистрация</button>
            </div>
          </div>
          <div className="profile-face"><Silhouette /></div>
        </div>
      </section>
    );
  }

  return (
    <section className="page container">
      <div className="profile-top">
        <div className="big-photo">
          <Silhouette color="hsl(240, 2%, 55%)" />
        </div>
        <div>
          <h1>{user.nick}</h1>
          <p className="gray">Группа {user.group} · {user.email}</p>
        </div>
        <Link className="button blue" to="/duel">К дуэли</Link>
      </div>

      <div className="card">
        <h2>Статистика</h2>
        <p className="gray">Elo {user.elo}, место вне топ-10</p>
        <Stats elo={user.elo} wins={0} losses={0} draws={0} />
      </div>

      <div className="profile-columns">
        <Invites incoming={incoming} outgoing={outgoing} answerInvite={answerInvite} />

        <div className="card">
          <h2>Управление 3D-моделью</h2>
          <p className="gray">
            Загрузка и публикация доступны при месте в топ-10. Сейчас кнопки неактивны.
          </p>
          <p>
            Один GLB 2.0 до 25 MiB, до 100 000 треугольников, до 10 mesh nodes, до 8 материалов, до 4 текстур
            2048×2048, внешние ссылки запрещены.
          </p>
          <div className="model-steps">
            <span>Quarantine</span>
            <span>Validation</span>
            <span>Preview</span>
            <span>Published</span>
          </div>
          <label className="checkbox">
            <input type="checkbox" disabled /> Показывать модель в лидерборде
          </label>
          <div className="buttons card-buttons">
            <button className="button" disabled>Загрузить GLB</button>
            <button className="button" disabled>Опубликовать</button>
            <button className="button" disabled>Удалить</button>
          </div>
        </div>
      </div>
    </section>
  );
}
