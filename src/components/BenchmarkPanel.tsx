import { drawdowns } from '../math/drawdown';
import type { AnalyticsController } from '../analytics/usePortfolioAnalytics';
import { BenchmarkSelector } from './BenchmarkSelector';
import { AnalyticsChart } from './AnalyticsChart';
import { AnalyticsMetric, Formula } from './AnalyticsMetric';
import { PortfolioIntelligencePanel } from './PortfolioIntelligencePanel';
import { numeric,pct } from '../utils/analyticsFormat';
import { useState } from 'react';

export function BenchmarkPanel({
  controller: c,
  detailed = false,
}: {
  controller: AnalyticsController;
  detailed?: boolean;
}) {
  const [window, setWindow] = useState<20 | 60 | 252>(20);
  const b = c.analytics.benchmark;
  const accountDrawdown=drawdowns(b.comparison.map(p=>({date:p.date,value:p.portfolio})));
  const benchmarkDrawdown=drawdowns(b.comparison.map(p=>({date:p.date,value:p.benchmark})));
  const sample = `${b.observations} строго общих интервалов · ${c.analytics.sample} · Rf ${c.rf}%`;
  const providerReason = c.errors.find((message) =>
    message.startsWith(`${c.benchmark}:`),
  );
  const observationReason =
    b.observations < 20
      ? `Недостаточно общих интервалов доходности портфеля и ${c.benchmark}: ${b.observations}/20.`
      : null;
  const chartReason =
    providerReason ??
    observationReason ??
    (c.analytics.performance.reason
      ? 'Разрыв в истории счёта прерывает график накопленной доходности. Для оценки чувствительности к рынку используются доступные интервалы с совпадающими датами.'
      : 'Для графика нужен общий непрерывный период.');

  return (
    <>
      <section className="card">
        <div className="section-heading">
          <h2>Портфель и рынок</h2>
          <BenchmarkSelector value={c.benchmark} onChange={c.setBenchmark} />
        </div>
        <p className="caption">
          Линия портфеля и {c.benchmark} строится по последовательным общим интервалам. Для регрессии даты начала и окончания каждого интервала должны совпадать.
        </p>
        <AnalyticsChart
          points={b.comparison.map((p) => ({
            date: p.date,
            value: p.portfolio,
            secondary: p.benchmark,
          }))}
          label="Портфель и рынок"
          secondaryLabel={c.benchmark}
          format={numeric}
          loading={c.loading}
          reason={chartReason}
        />
        <div className="analytics-metrics">
          {(['portfolioReturn', 'benchmarkReturn', 'alpha', 'beta'] as const).map(
            (metric) => (
              <AnalyticsMetric
                key={metric}
                metric={metric}
                value={b[metric]}
                sample={sample}
                ratio={metric === 'beta'}
                reason={
                  providerReason ??
                  observationReason ??
                  (['portfolioReturn', 'benchmarkReturn'].includes(metric)
                    ? chartReason
                    : null)
                }
              />
            ),
          )}
          {detailed && (
            <>
              <AnalyticsMetric metric="activeReturn" value={b.activeReturn} sample={sample} reason={chartReason} />
              <AnalyticsMetric
                metric="trackingError"
                value={b.trackingError}
                sample={sample}
                reason={providerReason ?? observationReason}
              />
              <AnalyticsMetric
                metric="informationRatio"
                value={b.informationRatio}
                sample={sample}
                ratio
                reason={providerReason ?? observationReason}
              />
              <AnalyticsMetric metric="benchmarkCorrelation" value={b.correlation} sample={sample} ratio reason={providerReason ?? observationReason} />
              <AnalyticsMetric metric="upsideCapture" value={b.upsideCapture} sample={sample} ratio reason={providerReason ?? 'Нужно минимум 20 общих интервалов роста бенчмарка.'} />
              <AnalyticsMetric metric="downsideCapture" value={b.downsideCapture} sample={sample} ratio reason={providerReason ?? 'Нужно минимум 20 общих интервалов снижения бенчмарка.'} />
            </>
          )}
        </div>
        <Formula name="Нормализация" formula="Indexₜ = 100 × Π(1 + rₜ)">
          Для накопленной доходности нужна непрерывная история. Для беты, альфы, ошибки следования и информационного коэффициента используются интервалы с совпадающими датами. Доходность бенчмарка берётся по ценам с поправкой на сплиты и дивиденды.
        </Formula>
        {detailed && <section className="benchmark-rolling">
          <div className="section-heading"><div><h3>Скользящая чувствительность к рынку</h3><p className="caption">Одинаковые последовательные дневные окна, {c.period}.</p></div><div className="chart-periods" aria-label="Окно сравнения с бенчмарком">{([20, 60, 252] as const).map(n => <button key={n} aria-pressed={window === n} onClick={() => setWindow(n)}>{n}D</button>)}</div></div>
          <h3>Риск на общих интервалах</h3><div className="table-scroll"><table><thead><tr><th>Показатель</th><th>Портфель</th><th>{c.benchmark}</th></tr></thead><tbody>
          <tr><th>Годовая волатильность</th><td>{pct(b.portfolioVolatility)}</td><td>{pct(b.benchmarkVolatility)}</td></tr>
          <tr><th>Максимальная просадка</th><td>{pct(accountDrawdown?.max)}</td><td>{pct(benchmarkDrawdown?.max)}</td></tr></tbody></table></div>
          <h4>Скользящая бета · {c.benchmark}</h4><AnalyticsChart points={c.analytics.rolling.beta[window].map(point => ({ ...point, caption: `${window}D · ${point.observations} observations` }))} label={`Скользящая бета к ${c.benchmark}`} format={numeric} loading={c.loading} reason={providerReason ?? `Недостаточно ${window} общих последовательных интервалов.`} />
          <h4>Скользящая корреляция · {c.benchmark}</h4><AnalyticsChart points={c.analytics.rolling.correlation[window].map(point => ({ ...point, caption: `${window}D · ${point.observations} observations` }))} label={`Скользящая корреляция с ${c.benchmark}`} format={numeric} loading={c.loading} reason={providerReason ?? `Недостаточно ${window} общих последовательных интервалов.`} />
          <Formula name="Скользящая чувствительность к рынку" formula="β=Cov(Rₚ,Rᵦ)/Var(Rᵦ); ρ=Corr(Rₚ,Rᵦ)">В каждом окне используются {window} общих последовательных интервалов. Для беты нужна ненулевая дисперсия доходности бенчмарка.</Formula>
        </section>}
      </section>
      {detailed && <PortfolioIntelligencePanel analytics={c.analytics} />}
    </>
  );
}
