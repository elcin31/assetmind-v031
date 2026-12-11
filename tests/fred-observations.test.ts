import { expect, it } from 'vitest';
import { archivedObservations, parseObservations, selectObservations } from '../server/fred/observations';

it('accepts a measured zero and skips a missing observation or another series', () => {
  const raw = 'observation_date,DGS10\n2026-01-02,0\n2026-01-05,.\n2026-01-06,3.8';
  const points = parseObservations(raw, 'DGS10');
  expect(points).toHaveLength(2);
  expect(selectObservations(points, '2026-01-06')).toEqual([{date: '2026-01-02', value: 0}]);
  expect(parseObservations(raw, 'DGS3MO')).toEqual([]);
});

it('limits archive coverage and identifies the original snapshot', () => {
  expect(archivedObservations('SP500')).toBeNull();
  expect(archivedObservations('DGS10', '1990-01-01')).toBeNull();
  const series = archivedObservations('DGS10', '2026-01-02');
  expect(series?.archived).toBe(true);
  expect(series?.points).toHaveLength(1);
  expect(series!.points[0].date < '2026-01-02').toBe(true);
  expect(Date.parse(series!.updatedAt)).toBeGreaterThan(0);
});
