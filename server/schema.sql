-- База TankKarte (Cloudflare D1). Применяется при каждом развёртывании, поэтому всё здесь можно выполнять повторно.
CREATE TABLE IF NOT EXISTS subs (
  endpoint  TEXT PRIMARY KEY,   -- адрес push-подписки телефона
  sub       TEXT NOT NULL,      -- подписка целиком (JSON: endpoint + ключи)
  lat       REAL NOT NULL,
  lng       REAL NOT NULL,
  label     TEXT,
  home      INTEGER DEFAULT 0,
  fuel      TEXT NOT NULL,
  radius    INTEGER NOT NULL,
  lang      TEXT NOT NULL,
  weekends  INTEGER DEFAULT 1,
  time      TEXT NOT NULL,      -- «06:30» по Берлину, шаг 15 минут
  created   INTEGER,
  last_sent TEXT,               -- дата последней утренней рассылки
  last_test INTEGER,
  fails     INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS subs_time ON subs (time);

-- Координаты храним с точностью ~100 м; старые, более точные записи огрубляются здесь же.
UPDATE subs SET lat = ROUND(lat, 3), lng = ROUND(lng, 3)
  WHERE lat <> ROUND(lat, 3) OR lng <> ROUND(lng, 3);

-- Очередь утренней рассылки: запись исчезает после удачной отправки, иначе — повтор через 15 минут.
CREATE TABLE IF NOT EXISTS queue (
  endpoint TEXT PRIMARY KEY,
  date     TEXT NOT NULL,       -- день рассылки по Берлину
  tries    INTEGER NOT NULL DEFAULT 0
);

-- Счётчики запросов для ограничения частоты: ключ = «вид|хэш адреса|минута». Сами IP не хранятся.
CREATE TABLE IF NOT EXISTS rate (
  k TEXT PRIMARY KEY,
  m INTEGER NOT NULL,           -- номер минуты (для очистки)
  n INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS price_cache (
  key  TEXT PRIMARY KEY,        -- «lat,lng,radius» (координаты округлены до ~100 м)
  at   INTEGER NOT NULL,
  body TEXT NOT NULL
);
