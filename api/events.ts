import { fetchProvider } from '../server/providerTransport.js';
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { publicSeries } from "../server/publicSeries.js";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") return res.status(405).end();
  const kind = String(req.query.kind ?? "");
  const symbol = String(req.query.symbol ?? "")
    .trim()
    .toUpperCase();
  const now = new Date();
  const from = now.toISOString().slice(0, 10),
    to = new Date(now.valueOf() + 90 * 86400000).toISOString().slice(0, 10);
  try {
    let events: { date: string; label: string }[] = [];
    if (kind === "fomc") {
      const html = await publicSeries(
        "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
        86400000,
      );
      const blocks = html.split(/(\d{4}) FOMC Meetings<\/a>/);
      if (blocks.length < 3) throw new Error("Формат календаря ФРС изменился.");
      for (let i = 1; i < blocks.length; i += 2) {
        for (const m of blocks[i + 1].matchAll(
          /fomc-meeting__month[^>]*>\s*<strong>([A-Za-z]+)<\/strong><\/div>\s*<div class="fomc-meeting__date[^>]*>(\d+)-(\d+)\*?<\/div>/g,
        )) {
          const stamp = Date.parse(
            m[1] + " " + m[3] + ", " + blocks[i] + " 12:00:00 GMT",
          );
          if (Number.isFinite(stamp))
            events.push({
              date: new Date(stamp).toISOString().slice(0, 10),
              label: "Завершение заседания FOMC",
            });
        }
      }
    } else {
      if (
        !["earnings", "dividend"].includes(kind) ||
        !/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)
      )
        return res
          .status(400)
          .json({ error: "Некорректный запрос календаря." });
      if (!process.env.FINNHUB_API_KEY)
        throw new Error("Источник календаря Finnhub не настроен.");
      const endpoint =
        kind === "earnings" ? "calendar/earnings" : "stock/dividend";
      const response = await fetchProvider(
        "https://finnhub.io/api/v1/" +
          endpoint +
          "?" +
          new URLSearchParams({ symbol, from, to }),
        {
          headers: { "X-Finnhub-Token": process.env.FINNHUB_API_KEY },
          signal: AbortSignal.timeout(6000),
        },
      );
      if (!response.ok)
        throw new Error(
          "Календарь Finnhub недоступен (HTTP " + response.status + ").",
        );
      const data = await response.json();
      const rows = kind === "earnings" ? data.earningsCalendar : data;
      if (!Array.isArray(rows))
        throw new Error("Источник не предоставил календарь.");
      events = rows
        .filter((row) => row.symbol === symbol && typeof row.date === "string")
        .map((row) => ({
          date: row.date,
          label:
            symbol +
            (kind === "earnings" ? " · Отчётность" : " · Экс-дивидендная дата"),
        }));
    }
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.json({
      events: events
        .filter((e) => e.date >= from && e.date <= to)
        .sort((a, b) => a.date.localeCompare(b.date)),
      from,
      to,
      updatedAt: now.toISOString(),
    });
  } catch (error) {
    return res
      .status(502)
      .json({
        error:
          error instanceof Error
            ? error.message
            : "Источник календаря недоступен",
      });
  }
}
