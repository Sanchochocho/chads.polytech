import { useState } from "react";
import Dialog from "./Dialog.jsx";

export default function RegisterDialog({ register, openDialog }) {
  const [nick, setNick] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [group, setGroup] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false); // ждём ответ сервера

  // Возвращает текст ошибки или пустую строку, если всё правильно
  function checkForm() {
    if (!nick || !email || !password) {
      return "Заполните никнейм, email и пароль.";
    }
    // такое же правило проверяет сервер
    if (!/^[A-Za-z0-9_]{3,24}$/.test(nick)) {
      return "Никнейм: 3–24 символов, латиница, цифры и «_».";
    }
    if (password.length < 8) {
      return "Пароль должен быть не короче 8 символов.";
    }

    return "";
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const errorText = checkForm();
    if (errorText) {
      setError(errorText);
      return;
    }
    setBusy(true);
    try {
      await register({ username: nick, email, password, group: group.trim() });
      openDialog(null);
    } catch (registerError) {
      setError(registerError.message); // например, никнейм или email уже заняты
      setBusy(false);
    }
  }

  return (
    <Dialog onClose={() => openDialog(null)}>
      <form onSubmit={handleSubmit}>
        <h2>Регистрация</h2>

        <label htmlFor="nick">Никнейм</label>
        <input
          id="nick"
          placeholder="3–24 символов: латиница, цифры, _"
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
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <label htmlFor="group">Группа (необязательно)</label>
        <input
          id="group"
          placeholder="например, ПО-21"
          maxLength="64"
          value={group}
          onChange={(event) => setGroup(event.target.value)}
        />

        <div className="error" role="alert">{error}</div>
        <div className="buttons">
          <button className="button blue" disabled={busy}>Создать аккаунт</button>
          <button className="button" type="button" onClick={() => openDialog(null)}>Закрыть</button>
          <button className="button" type="button" onClick={() => openDialog("login")}>Уже есть аккаунт</button>
        </div>
      </form>
    </Dialog>
  );
}
