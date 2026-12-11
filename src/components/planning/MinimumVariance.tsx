import { useWeightLimits } from "../WeightLimits";
import { useMemo } from "react";
import type { PortfolioAnalytics } from "../../math/analytics";
import { planningMinimumVariance } from "../../math/planningDecisions";
import { pct } from "../../utils/analyticsFormat";
export function MinimumVariance({
  analytics,
}: {
  analytics: PortfolioAnalytics;
}) {
  const { limits, fields, feasible } = useWeightLimits(analytics.matrix?.symbols ?? []);
  const { result: r, reason } = useMemo(
    () => feasible ? planningMinimumVariance(analytics, limits) : { result: null, reason: null },
    [analytics, limits, feasible],
  );
  return (
    <section className="card">
      <h2>Портфель минимальной дисперсии</h2>
      <p className="caption">
        Модель распределяет капитал между бумагами без коротких позиций и ищет веса с минимальной дисперсией. Окно оценки ковариаций ·{" "}
        {analytics.riskHorizon}. Комиссии, налоги и торговые лоты в модель не входят.
      </p>
      <p className="caption">Покрытие: {analytics.matrixSample}. Результат зависит от исторического окна и ограничений на веса.</p>
      {fields}
      {!analytics.matrix && <p className="notice">{analytics.riskMatrix.reason ?? 'Для оценки ковариаций нужны общие доходности бумаг.'}</p>}
      {analytics.matrix && !r && reason && <p className="notice">{reason}</p>}
      {r && (
        <>
          <div className="planning-stats">
            <div>
              <span>Текущая волатильность</span>
              <b>{pct(r.currentVolatility)}</b>
            </div>
            <div>
              <span>Волатильность оптимизированного состава</span>
              <b>{pct(r.optimizedVolatility)}</b>
            </div>
            <div>
              <span>Снижение волатильности</span>
              <b>{pct(r.volatilityReduction)}</b>
            </div>
            <div>
              <span>Односторонний оборот</span>
              <b>{pct(r.turnover)}</b>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Актив</th>
                  <th>Текущий вес</th>
                  <th>Расчётный вес</th>
                </tr>
              </thead>
              <tbody>
                {r.weights.map((row) => (
                  <tr key={row.symbol}>
                    <td>{row.symbol}</td>
                    <td>{pct(row.currentWeight)}</td>
                    <td>{pct(row.optimizedWeight)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
