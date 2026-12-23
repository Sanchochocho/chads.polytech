import { useState } from "react";
import Dialog from "./Dialog.jsx";

export default function RegisterDialog({ users, players, register, openDialog }) {
  const [nick, setNick] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [group, setGroup] = useState("");
  const [error, setError] = useState("");

  // Возвращает текст ошибки или пустую строку, если всё правильно
  function checkForm() {
    if (!nick || !email || !password || !group.trim()) {
      return "Заполните все поля.";
    }
    // от 3 до 20 символов: латинские буквы, цифры и _
    if (!/^[A-Za-z0-9_]{3,20}$/.test(nick)) {
      return "Никнейм: 3–20 символов, латиница, цифры и «_».";
    }
    if (password.length < 8) {
      return "Пароль должен быть не короче 8 символов.";
    }

    const nickTaken = [...users, ...players].some((item) => item.nick.toLowerCase() === nick.toLowerCase());
    const emailTaken = users.some((user) => user.email === email);
    if (nickTaken || emailTaken) {
      return "Никнейм или email уже заняты.";
    }
    return "";
  }

  function handleSubmit(event) {
    event.preventDefault();

    const errorText = checkForm();
    if (errorText) {
      setError(errorText);
    } else {
      register({ nick, email, password, group: group.trim(), elo: 1000 });
    }
  }

  return (
    <Dialog onClose={() => openDialog(null)}>
      <form onSubmit={handleSubmit}>
        <h2>Регистрация</h2>

        <label htmlFor="nick">Никнейм</label>
        <input
          id="nick"
          placeholder="3–20 символов: латиница, цифры, _"
          value={nick}
          onChange={(event) => setNick(event.target.value)}
        />

        <label htmlFor="email">Email</label>
        <input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />

        <label htmlFor="password">Пароль</label>
        <input
          id="password"
          type="password"
          placeholder="не короче 8 символов"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <label htmlFor="group">Группа</label>
        <input
          id="group"
          placeholder="например, ПО-21"
          value={group}
          onChange={(event) => setGroup(event.target.value)}
        />

        <div className="error">{error}</div>
        <div className="buttons">
          <button className="button white">Создать аккаунт</button>
          <button className="button" type="button" onClick={() => openDialog(null)}>Закрыть</button>
          <button className="button" type="button" onClick={() => openDialog("login")}>Уже есть аккаунт</button>
        </div>
      </form>
    </Dialog>
  );
}
