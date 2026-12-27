import { useEffect, useState } from "react";
import Stars from "./Stars.jsx";
import { getReviews, saveReview } from "../api/index.js";

// Отзывы хранит сервер. У каждого участника один отзыв: новый заменяет прежний.
export default function Reviews({ user, openDialog, showMessage }) {
  const [reviews, setReviews] = useState([]);
  const [text, setText] = useState("");
  const [stars, setStars] = useState(5);
  const [error, setError] = useState("");

  function load() {
    getReviews().then(setReviews).catch(() => {});
  }
  useEffect(load, []);

  async function sendReview() {
    if (text.trim().length < 10) {
      setError("Напишите хотя бы 10 символов.");
      return;
    }
    try {
      await saveReview(stars, text.trim());
      setText("");
      setStars(5);
      setError("");
      showMessage("Спасибо! Отзыв опубликован.");
      load();
    } catch (sendError) {
      setError(sendError.message);
    }
  }

  return (
    <>
      <h2 className="section-title">Что говорят участники</h2>
      {reviews.length === 0 && <p className="gray">Отзывов пока нет. Ваш может стать первым.</p>}
      <div className="reviews">
        {reviews.map((review) => (
          <article className="card review" key={review.username}>
            <div className="review-top">
              <b>{review.username}</b>
              <Stars value={review.stars} />
            </div>
            <p>{review.text}</p>
            <p className="gray">{new Date(review.updatedAt).toLocaleDateString("ru-RU")}</p>
          </article>
        ))}
      </div>

      <div className="card review-form">
        <h2>Оставить отзыв</h2>
        {user ? (
          <>
            <p className="gray">Вы пишете как {user.nick}. Новый отзыв заменит ваш прежний.</p>
            <Stars value={stars} onSelect={setStars} />
            <label htmlFor="review">Текст отзыва</label>
            <textarea
              id="review"
              rows="3"
              maxLength="300"
              placeholder="Что понравилось, что улучшить"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <div className="error">{error}</div>
            <button className="button blue" onClick={sendReview}>Отправить отзыв</button>
          </>
        ) : (
          <>
            <p className="gray">Оставлять отзывы могут только зарегистрированные участники.</p>
            <button className="button blue" onClick={() => openDialog("login")}>Войти</button>
          </>
        )}
      </div>
    </>
  );
}
