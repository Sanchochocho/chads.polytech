-- Данные, которые нужны сайту KANON: отзывы, размеры 3D-моделей и пометка демо-участников.

-- Один отзыв на участника: повторная отправка обновляет прежний.
CREATE TABLE reviews (
  user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  stars      INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  body       TEXT NOT NULL CHECK (char_length(body) BETWEEN 10 AND 300),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reviews_updated_idx ON reviews (updated_at DESC);

-- Рост модели и высота глаз в метрах: по ним сайт наводит камеру на лицо.
ALTER TABLE avatars_3d ADD COLUMN model_height REAL;
ALTER TABLE avatars_3d ADD COLUMN eye_height REAL;

-- Вымышленные участники из npm run demo:seed. Удаляются командой npm run demo:clear.
ALTER TABLE users ADD COLUMN is_demo BOOLEAN NOT NULL DEFAULT FALSE;
