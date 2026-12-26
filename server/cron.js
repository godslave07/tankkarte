/* Воркер расписания TankKarte: каждые 15 минут рассылает утренние уведомления тем,
 * у кого выбрано текущее время (по Берлину). Неудачные отправки повторяются в следующие запуски.
 * Подписки, очередь и цены — в общей базе D1. */
import { berlinNow, deliver } from "./lib.js";

const MAX_TRIES = 4;   // первая попытка + 3 повтора через 15, 30 и 45 минут

export default {
  async scheduled(event, env, ctx) {
    const now = berlinNow(new Date(event.scheduledTime));
    const slotMin = Math.floor(now.mm / 15) * 15;
    const slot = `${String(now.hh).padStart(2, "0")}:${String(slotMin).padStart(2, "0")}`;
    // Сначала ставим в очередь, потом отправляем: если запуск прервётся на середине, остальные дождутся следующего.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM queue WHERE date <> ? OR tries >= ?").bind(now.date, MAX_TRIES),
      env.DB.prepare(
        `INSERT OR IGNORE INTO queue (endpoint, date)
         SELECT endpoint, ?1 FROM subs
         WHERE time = ?2 AND (last_sent IS NULL OR last_sent <> ?1) AND (weekends = 1 OR ?3 < 5)`,
      ).bind(now.date, slot, now.weekday),
      env.DB.prepare("UPDATE queue SET tries = tries + 1"),
    ]);
    const { results } = await env.DB.prepare(
      "SELECT subs.* FROM queue JOIN subs ON subs.endpoint = queue.endpoint ORDER BY queue.tries",
    ).all();
    let sent = 0, failed = 0;
    for (const row of results) {
      try {
        const status = await deliver(env, row);
        if (status >= 200 && status < 300) {
          sent++;
          await env.DB.batch([
            env.DB.prepare("UPDATE subs SET last_sent = ?, fails = 0 WHERE endpoint = ?").bind(now.date, row.endpoint),
            env.DB.prepare("DELETE FROM queue WHERE endpoint = ?").bind(row.endpoint),
          ]);
        } else {
          failed++;
          await env.DB.prepare("UPDATE subs SET fails = fails + 1 WHERE endpoint = ?").bind(row.endpoint).run();
        }
      } catch (e) {
        failed++;
        console.error("deliver", e);
      }
    }
    // Старые счётчики ограничения частоты.
    await env.DB.prepare("DELETE FROM rate WHERE m < ?").bind(Math.floor(Date.now() / 60000) - 5).run();
    // Раз в сутки — чистка старого кэша цен.
    if (slot === "03:00") {
      await env.DB.prepare("DELETE FROM price_cache WHERE at < ?").bind(Date.now() - 24 * 3600_000).run();
    }
    console.log(`slot ${now.date} ${slot}: ${results.length} subs, sent ${sent}, failed ${failed}`);
  },
};
