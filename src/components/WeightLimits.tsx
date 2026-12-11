import { useMemo, useState } from 'react';

export function useWeightLimits(symbols: string[]) {
  const [maximum, setMaximum] = useState('100');
  const [individual, setIndividual] = useState<Record<string, string>>({});
  const limits = useMemo(() => symbols.map(symbol => {
    const value = individual[symbol]?.trim();
    return Math.min(Number(maximum), value ? Number(value) : 100) / 100;
  }), [maximum, individual, symbols]);
  const invalid = !maximum || Number(maximum) > 100 || Number(maximum) <= 0 ||
    symbols.some(symbol => Number(individual[symbol]) > 100 || Number(individual[symbol]) < 0);
  const feasible = !invalid && limits.reduce((sum, limit) => sum + limit, 0) >= 1 - 1e-12;

  const fields = <div>
    <label>Общий максимум веса, % <input className="input" type="number" step="any" min="0" max="100"
      value={maximum} onChange={event => setMaximum(event.target.value)} /></label>
    <details><summary>Ограничения по активам</summary>
      {symbols.map(symbol => <label key={symbol}>{symbol} · максимум, %
        <input className="input" type="number" min="0" max="100" step="any"
          value={individual[symbol] ?? ''} placeholder={maximum}
          onChange={event => setIndividual({ ...individual, [symbol]: event.target.value })} />
      </label>)}
    </details>
    {symbols.length > 0 && !feasible && <p role="status">{invalid
      ? 'Введите допустимые границы от 0 до 100%.'
      : 'Сумма допустимых весов меньше 100%.'}</p>}
  </div>;
  return { limits, feasible, fields };
}
