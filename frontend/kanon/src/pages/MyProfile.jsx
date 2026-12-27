import { useState } from "react";
import { Link } from "react-router-dom";
import Invites from "../components/Invites.jsx";
import Silhouette from "../components/Silhouette.jsx";
import Stats from "../components/Stats.jsx";
import { saveProfile } from "../api/index.js";

export default function MyProfile({ user, loading, duels, answerInvite, openDialog, refreshUser, showMessage }) {
  const [editing, setEditing] = useState(false); // открыта ли форма с группой

  if (loading) return <section className="page container"><h1>Профиль</h1></section>;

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
          <p className="gray">{user.group ? `Группа ${user.group}` : "Группа не указана"} · {user.email}</p>
        </div>
        <div className="buttons">
          <button className="button" onClick={() => setEditing(!editing)}>Изменить группу</button>
          <Link className="button blue" to="/duel">К дуэли</Link>
        </div>
      </div>

      {editing && (
        <GroupForm
          user={user}
          onSaved={async () => {
            await refreshUser();
            setEditing(false);
            showMessage("Профиль сохранён.");
          }}
        />
      )}

      <div className="card">
        <h2>Статистика</h2>
        <p className="gray">Elo {user.elo}, место {user.place}{user.place <= 10 && " · топ-10"}. Победы, поражения и ничьи считаются в рейтинговых дуэлях.</p>
        <Stats player={user} />
      </div>

      <div className="profile-columns">
        <Invites user={user} duels={duels} answerInvite={answerInvite} />

        <div className="card">
          <h2>Управление 3D-моделью</h2>
          <p className="gray">
            Загрузка ещё в разработке, поэтому кнопки неактивны. Она откроется участникам топ-10.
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

// Группа и её видимость. Больше ничего в профиле менять нельзя: рейтинг и статистику считает сервер.
function GroupForm({ user, onSaved }) {
  const [group, setGroup] = useState(user.group ?? "");
  const [showGroup, setShowGroup] = useState(user.showGroup);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    try {
      await saveProfile({ group: group.trim() || null, showGroup });
      await onSaved();
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  return (
    <form className="card group-form" onSubmit={handleSubmit}>
      <label htmlFor="my-group">Группа</label>
      <input id="my-group" maxLength="64" value={group} onChange={(event) => setGroup(event.target.value)} />
      <label className="checkbox">
        <input type="checkbox" checked={showGroup} onChange={(event) => setShowGroup(event.target.checked)} />
        Показывать группу другим участникам
      </label>
      <div className="error" role="alert">{error}</div>
      <button className="button blue">Сохранить</button>
    </form>
  );
}
