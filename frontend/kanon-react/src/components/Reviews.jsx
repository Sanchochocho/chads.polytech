import { useState } from "react";
import Stars from "./Stars.jsx";
import { reviews as fakeReviews } from "../data/fake.js";

// Отзывы пользователя лежат в localStorage - это память браузера
function loadReviews() {
  const saved = localStorage.getItem("kanon_reviews");
  return saved ? JSON.parse(saved) : [];
}

export default function Reviews({ user, openDialog, showMessage }) {
  const [myReviews, setMyReviews] = useState(loadReviews);
  const [text, setText] = useState("");
  const [stars, setStars] = useState(5);
  const [error, setError] = useState("");

  function sendReview() {
    if (text.trim().length < 10) {
      setError("Напишите хотя бы 10 символов.");
      return;
    }

    const review = {
      nick: user.nick,
      stars: stars,
      text: text.trim(),
      date: new Date().toLocaleDateString("ru-RU"),
    };
    const newList = [review, ...myReviews];
    setMyReviews(newList);
    localStorage.setItem("kanon_reviews", JSON.stringify(newList));

    setText("");
    setStars(5);
    setError("");
    showMessage("Спасибо! Отзыв опубликован.");
  }

  return (
    <>
      <h2 className="section-title">Что говорят участники</h2>
      <div className="reviews">
        {[...myReviews, ...fakeReviews].map((review, index) => (
          <article className="card review" key={index}>
            <div className="review-top">
              <b>{review.nick}</b>
              <Stars value={review.stars} />
            </div>
            <p>{review.text}</p>
            <p className="gray">{review.date}</p>
          </article>
        ))}
      </div>

      <div className="card review-form">
        <h2>Оставить отзыв</h2>
        {user ? (
          <>
            <p className="gray">Вы пишете как {user.nick}.</p>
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
            <button className="button white" onClick={sendReview}>Отправить отзыв</button>
          </>
        ) : (
          <>
            <p className="gray">Оставлять отзывы могут только зарегистрированные участники.</p>
            <button className="button white" onClick={() => openDialog("login")}>Войти</button>
          </>
        )}
      </div>
    </>
  );
}
