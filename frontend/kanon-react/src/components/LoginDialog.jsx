import { useState } from "react";
import Dialog from "./Dialog.jsx";

export default function LoginDialog({ users, login, openDialog }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(event) {
    event.preventDefault(); // не перезагружать страницу

    const found = users.find((user) => user.email === email && user.password === password);
    if (found) {
      login(found);
    } else {
      setError("Неверный email или пароль. Проверьте данные и попробуйте снова.");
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
          placeholder="demo@kanon.test"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />

        <label htmlFor="password">Пароль</label>
        <input
          id="password"
          type="password"
          placeholder="demo12345"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <div className="error">{error}</div>
        <div className="buttons">
          <button className="button white">Войти</button>
          <button className="button" type="button" onClick={() => openDialog(null)}>Закрыть</button>
          <button className="button" type="button" onClick={() => openDialog("register")}>Регистрация</button>
        </div>
      </form>
    </Dialog>
  );
}
