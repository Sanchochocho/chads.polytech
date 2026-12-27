import { useEffect } from "react";
import { getOpponent } from "../hooks/useDuels.js";
import { secondsLeft, useNow } from "../hooks/useNow.js";

// Всплывающее приглашение на дуэль. Видно на любой странице сайта.
export default function InviteToast({ invite, userId, answerInvite, close }) {
  const seconds = secondsLeft(invite.inviteExpiresAt, useNow());

  // Время вышло: окно закрывается само
  useEffect(() => {
    if (seconds === 0) close();
  }, [seconds]);

  return (
    <div className="toast invite-toast" role="status">
      <span>{getOpponent(invite, userId)?.username} зовёт на дуэль · {seconds} с</span>
      <span className="buttons">
        <button className="button blue" onClick={() => answerInvite(invite, "accept")}>Принять</button>
        <button className="button" onClick={() => answerInvite(invite, "decline")}>Отклонить</button>
      </span>
    </div>
  );
}
