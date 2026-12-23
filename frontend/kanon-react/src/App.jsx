import { useEffect, useState } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Header from "./components/Header.jsx";
import Footer from "./components/Footer.jsx";
import LoginDialog from "./components/LoginDialog.jsx";
import RegisterDialog from "./components/RegisterDialog.jsx";
import Home from "./pages/Home.jsx";
import Duel from "./pages/Duel.jsx";
import Leaders from "./pages/Leaders.jsx";
import MyProfile from "./pages/MyProfile.jsx";
import PlayerProfile from "./pages/PlayerProfile.jsx";
import { players, users, invitesFrom } from "./data/fake.js";

// Приглашение живёт 60 секунд
function createInvite(nick) {
  return { nick: nick, status: "PENDING", expires: Date.now() + 60000 };
}

export default function App() {
  const [allUsers, setAllUsers] = useState(users); // все аккаунты
  const [user, setUser] = useState(null); // кто вошёл (null - никто)
  const [dialog, setDialog] = useState(null); // открытое окно: "login", "register" или null
  const [message, setMessage] = useState(""); // всплывающее сообщение внизу
  const [incoming, setIncoming] = useState(invitesFrom.map(createInvite)); // входящие приглашения
  const [outgoing, setOutgoing] = useState([]); // исходящие приглашения

  const navigate = useNavigate();
  const location = useLocation();

  // При переходе на другую страницу прокручиваем наверх
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  // Сообщение исчезает через 2,8 секунды
  useEffect(() => {
    const timer = setTimeout(() => setMessage(""), 2800);
    return () => clearTimeout(timer);
  }, [message]);

  function login(foundUser) {
    setUser(foundUser);
    setDialog(null);
  }

  function register(newUser) {
    setAllUsers([...allUsers, newUser]);
    login(newUser);
    navigate("/profile");
  }

  function sendInvite(nick) {
    if (!user) {
      setDialog("login");
      return;
    }

    const alreadySent = outgoing.some((invite) => invite.nick === nick && invite.expires > Date.now());
    if (alreadySent) {
      setMessage(`Приглашение для ${nick} уже отправлено`);
      return;
    }

    setOutgoing([...outgoing, createInvite(nick)]);
    setMessage(`Приглашение на дуэль отправлено: ${nick}. Действует 60 секунд.`);
  }

  // Принять или отклонить входящее приглашение
  function answerInvite(answered, status) {
    setIncoming(incoming.map((invite) => (invite === answered ? { ...invite, status: status } : invite)));
    if (status === "ACCEPTED") {
      navigate("/duel");
    }
  }

  return (
    <>
      <Header user={user} openDialog={setDialog} logout={() => setUser(null)} />

      <main>
        <Routes>
          <Route
            path="/"
            element={
              <Home
                user={user}
                players={players}
                incoming={incoming}
                openDialog={setDialog}
                showMessage={setMessage}
              />
            }
          />
          <Route path="/duel" element={<Duel players={players} />} />
          <Route path="/leaders/:nick?" element={<Leaders players={players} sendInvite={sendInvite} />} />
          <Route
            path="/profile"
            element={
              <MyProfile
                user={user}
                incoming={incoming}
                outgoing={outgoing}
                answerInvite={answerInvite}
                openDialog={setDialog}
              />
            }
          />
          <Route path="/profile/:nick" element={<PlayerProfile players={players} sendInvite={sendInvite} />} />
        </Routes>
      </main>

      <Footer />

      {message && <div className="toast" role="status">{message}</div>}
      {dialog === "login" && <LoginDialog users={allUsers} login={login} openDialog={setDialog} />}
      {dialog === "register" && (
        <RegisterDialog users={allUsers} players={players} register={register} openDialog={setDialog} />
      )}
    </>
  );
}
