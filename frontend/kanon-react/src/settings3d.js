// Умеет ли браузер показывать 3D (WebGL). Если нет, на сайте останутся обычные картинки.
export const canUse3D = document.createElement("canvas").getContext("webgl2") !== null;

// Включил ли человек в системе настройку "меньше анимации"
export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
