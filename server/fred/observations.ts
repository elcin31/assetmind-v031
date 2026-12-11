import archive from './observations.json' with { type: 'json' };

type Observation = { date: string; value: number };

export function parseObservations(csv: string, id: string): Observation[] {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== 'observation_date,' + id) return [];
  return lines.flatMap(line => {
    const [date, text] = line.split(',');
    const value = Number(text);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && text?.trim() && Number.isFinite(value)
      ? [{ date, value }]
      : [];
  });
}

export function selectObservations(points: Observation[], before?: string): Observation[] {
  return before ? points.filter(p => p.date < before).slice(-1) : points.slice(-252);
}

export function archivedObservations(id: string, before?: string) {
  if (!Object.hasOwn(archive.series, id)) return null;
  const rows = archive.series[id as keyof typeof archive.series];
  const points = selectObservations(rows.map(([date, value]) => ({ date: String(date), value: Number(value) })), before);
  if (!points.length) return null;
  return { id, points, updatedAt: archive.retrievedAt, source: 'FRED', archived: true };
}
