import type { VercelRequest, VercelResponse } from '@vercel/node';
import { publicSeries } from '../server/publicSeries.js';
import { archivedObservations, parseObservations, selectObservations } from '../server/fred/observations.js';
import { marketSeries } from '../src/data/marketSeries.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).end();
  const id = String(req.query.id ?? '');
  if (!marketSeries.some(([key]) => key === id))
    return res.status(400).json({ error: 'Неизвестный ряд FRED.' });
  const before = req.query.before;
  if (before !== undefined && (typeof before !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(before)))
    return res.status(400).json({ error: 'Некорректная дата.' });

  try {
    const raw = await publicSeries('https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + id, 3600000);
    const points = selectObservations(parseObservations(raw, id), before);
    if (!points.length) throw new Error('Для ряда отсутствуют числовые наблюдения.');
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
    return res.json({ id, points, updatedAt: new Date().toISOString(), source: 'FRED', archived: false });
  } catch {
    const archive = archivedObservations(id, before);
    if (archive) {
      res.setHeader('Cache-Control', 'public, s-maxage=300');
      return res.json(archive);
    }
    return res.status(502).json({ error: 'Источник FRED недоступен или не содержит наблюдений за период. Для ряда нет подходящего архива.' });
  }
}
