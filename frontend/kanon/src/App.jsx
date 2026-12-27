import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Header from "./components/Header.jsx";
import Footer from "./components/Footer.jsx";
import InviteToast from "./components/InviteToast.jsx";
import LoginDialog from "./components/LoginDialog.jsx";
import RegisterDialog from "./components/RegisterDialog.jsx";
import Home from "./pages/Home.jsx";
import Duel from "./pages/Duel.jsx";
import DuelRoom from "./pages/DuelRoom.jsx";
import Leaders from "./pages/Leaders.jsx";
import MyProfile from "./pages/MyProfile.jsx";
import PlayerProfile from "./pages/PlayerProfile.jsx";
import { useSession } from "./hooks/useSession.js";
import { useDuels } from "./hooks/useDuels.js";

export default function App() {
  const [dialog, setDialog] = useState(null); // открытое окно: "login", "register" или null
  const [message, setMessage] = useState(""); // всплывающее сообщение внизу
  const navigate = useNavigate();
  const location = useLocation();

  const session = useSession();
  const { user, loading, config, offline } = session;

  function openDuel(duel) {
    navigate(`/duel/${duel.id}`);
  }
  const { duels, newInvite, hideInvite, invite, answer } = useDuels(user, openDuel);

  // При переходе на другую страницу прокручиваем наверх и обновляем свой рейтинг
  useEffect(() => {
    window.scrollTo(0, 0);
    if (user) session.refresh().catch(() => {});
  }, [location.pathname]);

  // Сообщение исчезает через 4 секунды
  useEffect(() => {
    const timer = setTimeout(() => setMessage(""), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  async function sendInvite(player) {
    if (!user) {
      setDialog("login");
      return;
    }
    try {
      await invite(player);
      setMessage(`Приглашение отправлено: ${player.nick}. Оно действует 60 секунд.`);
    } catch (error) {
      setMessage(error.message);
    }
  }

  // Принять, отклонить или отменить приглашение
  async function answerInvite(duel, action) {
    try {
      const updated = await answer(duel, action);
      if (action === "accept" && updated.status === "CONNECTING") openDuel(updated);
      if (updated.status === "EXPIRED") setMessage("Время приглашения вышло.");
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function logout() {
    try {
      await session.logout();
      navigate("/");
    } catch (error) {
      setMessage(error.message);
    }
  }

  return (
    <>
      <Header user={user} loading={loading} openDialog={setDialog} logout={logout} />

      <main>
        <Routes>
          <Route
            path="/"
            element={<Home user={user} duels={duels} openDialog={setDialog} showMessage={setMessage} />}
          />
          <Route path="/duel" element={<Duel user={user} duels={duels} config={config} openDialog={setDialog} />} />
          <Route
            path="/duel/:id"
            element={<DuelRoom user={user} loading={loading} config={config} openDialog={setDialog} />}
          />
          <Route path="/leaders/:nick?" element={<Leaders user={user} sendInvite={sendInvite} />} />
          <Route
            path="/profile"
            element={
              <MyProfile
                user={user}
                loading={loading}
                duels={duels}
                answerInvite={answerInvite}
                openDialog={setDialog}
                refreshUser={session.refresh}
                showMessage={setMessage}
              />
            }
          />
          <Route path="/profile/:nick" element={<PlayerProfile user={user} sendInvite={sendInvite} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <Footer config={config} />

      {offline && <div className="toast" role="status">Сервер не отвечает. Подключаемся…</div>}
      {!offline && message && <div className="toast" role="status">{message}</div>}
      {!offline && !message && newInvite && (
        <InviteToast invite={newInvite} userId={user?.id} answerInvite={answerInvite} close={hideInvite} />
      )}

      {dialog === "login" && <LoginDialog login={session.login} openDialog={setDialog} />}
      {dialog === "register" && (
        <RegisterDialog
          register={async (form) => {
            await session.register(form);
            navigate("/profile");
          }}
          openDialog={setDialog}
        />
      )}
    </>
  );
}
