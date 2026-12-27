import { Link, NavLink } from "react-router-dom";
import Logo from "./Logo.jsx";

export default function Header({ user, loading, openDialog, logout }) {
  return (
    <header>
      <Link className="logo" to="/" aria-label="KANON, на главную">
        <Logo />
      </Link>

      <nav>
        <NavLink to="/">Главная</NavLink>
        <NavLink to="/duel">Дуэль</NavLink>
        <NavLink to="/leaders">Лидерборд</NavLink>
        <NavLink to="/profile">Профиль</NavLink>
      </nav>

      {loading ? null : user ? (
        <div className="buttons">
          <Link className="my-nick" to="/profile">{user.nick}</Link>
          <button className="button" onClick={logout}>Выйти</button>
        </div>
      ) : (
        <div className="buttons">
          <button className="login-button" onClick={() => openDialog("login")}>Войти</button>
          <button className="button" onClick={() => openDialog("register")}>Регистрация</button>
        </div>
      )}
    </header>
  );
}
