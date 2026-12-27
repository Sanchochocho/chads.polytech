import { useState } from "react";
import Dialog from "./Dialog.jsx";

export default function LoginDialog({ login, openDialog }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false); // ждём ответ сервера

  async function handleSubmit(event) {
    event.preventDefault(); // не перезагружать страницу
    setBusy(true);
    try {
      await login(email, password);
      openDialog(null);
    } catch (loginError) {
      setError(loginError.message);
      setBusy(false);
    }
  }

  return (
    <Dialog onClose={() => openDialog(null)}>
      <form onSubmit={handleSubmit}>
        <h2>Вход</h2>

        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />

        <label htmlFor="password">Пароль</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <div className="error" role="alert">{error}</div>
        <div className="buttons">
          <button className="button blue" disabled={busy}>Войти</button>
          <button className="button" type="button" onClick={() => openDialog(null)}>Закрыть</button>
          <button className="button" type="button" onClick={() => openDialog("register")}>Регистрация</button>
        </div>
      </form>
    </Dialog>
  );
}
