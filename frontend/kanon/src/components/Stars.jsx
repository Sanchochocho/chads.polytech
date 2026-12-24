// Оценка от 1 до 5. Если передать onSelect, на штрихи можно нажимать.
export default function Stars({ value, onSelect }) {
  const numbers = [1, 2, 3, 4, 5];
  const icon = (
    <svg viewBox="0 0 12 20" aria-hidden="true">
      <path d="M5 1h6L7 19H1z" />
    </svg>
  );

  if (onSelect) {
    return (
      <div className="stars-input">
        {numbers.map((number) => (
          <button
            key={number}
            type="button"
            className={number <= value ? "active" : ""}
            aria-label={`${number} из 5`}
            onClick={() => onSelect(number)}
          >
            {icon}
          </button>
        ))}
      </div>
    );
  }

  return (
    <span className="stars" role="img" aria-label={`Оценка ${value} из 5`}>
      {numbers.map((number) => (
        <i key={number} className={number <= value ? "active" : ""}>{icon}</i>
      ))}
    </span>
  );
}
