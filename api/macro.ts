import type { VercelRequest, VercelResponse } from "@vercel/node";
import { publicSeries } from "../server/publicSeries.js";
import { marketSeries } from "../src/data/marketSeries.js";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") return res.status(405).end();
  const id = String(req.query.id ?? "");
  if (!marketSeries.some(([key]) => key === id))
    return res.status(400).json({ error: "Неизвестный ряд FRED." });
  try {
    const raw = await publicSeries(
      "https://fred.stlouisfed.org/graph/fredgraph.csv?id=" + id,
      3600000,
    );
    const before =
      typeof req.query.before === "string" ? req.query.before : undefined;
    if (before && !/^\d{4}-\d{2}-\d{2}$/.test(before))
      return res.status(400).json({ error: "Некорректная дата." });
    const points = raw
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .flatMap((line) => {
        const [date, number] = line.split(",");
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !number?.trim() ||
          !Number.isFinite(Number(number))
        )
          return [];
        return [{ date, value: Number(number) }];
      })
      .filter((p) => !before || p.date < before)
      .slice(before ? -1 : -252);
    if (!points.length)
      throw new Error("Для ряда отсутствуют числовые наблюдения.");
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.json({ id, points, updatedAt: new Date().toISOString() });
  } catch (error) {
    return res
      .status(502)
      .json({
        error: error instanceof Error ? error.message : "Источник недоступен.",
      });
  }
}
