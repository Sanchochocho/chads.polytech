import { useEffect, useState } from "react";

// Текущее время, которое обновляется само. Нужно для обратного отсчёта.
export function useNow(milliseconds = 1000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), milliseconds);
    return () => clearInterval(timer);
  }, [milliseconds]);
  return now;
}

export function secondsLeft(date, now) {
  return date ? Math.max(0, Math.ceil((Date.parse(date) - now) / 1000)) : null;
}
