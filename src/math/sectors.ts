import data from "../data/sectorMembership.json";
const members: Record<string, string> = data.members;
const sources: Record<string, { sector: string; asOf: string; url: string }> =
  data.sources;
export function sectorOf(symbol: string) {
  const fund = members[symbol.replace("-", ".")];
  return sources[fund] ?? null;
}
export function sectorTotals(rows: { symbol: string; value: number }[]) {
  const sums = new Map<string, number>();
  for (const row of rows) {
    const sector = sectorOf(row.symbol)?.sector ?? "Без классификации";
    sums.set(sector, (sums.get(sector) ?? 0) + row.value);
  }
  return [...sums].sort((a, b) => b[1] - a[1]);
}
