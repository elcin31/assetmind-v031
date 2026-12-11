import type { AnalyticsController } from '../analytics/usePortfolioAnalytics';
import type { Period } from '../types/analytics';
import { AnalyticsChart } from './AnalyticsChart';
import { Formula } from './AnalyticsMetric';
import { pct } from '../utils/analyticsFormat';
import { formatCurrency } from '../utils/format';

export function PeriodSelector({
  controller: c,
}: {
  controller: AnalyticsController;
}) {
  return (
    <div className="chart-periods" role="group" aria-label="Период аналитики">
      {(['1M', '3M', '6M', 'YTD', '1Y', 'ALL'] as Period[]).map((p) => (
        <button
          key={p}
          aria-pressed={c.period === p}
          onClick={() => c.setPeriod(p)}
        >
          {p}
        </button>
      ))}
    </div>
  );
}

export function PortfolioHistoryChart({
  controller: c,
  currency,
}: {
  controller: AnalyticsController;
  currency: string;
}) {
  const a = c.analytics;
  const points = a.readouts.map((p) => ({
    date: p.date,
    value: p.value,
    caption: `Доходность периода: ${pct(p.periodReturn)}`,
  }));
  return (
    <section className="card portfolio-history">
      <div className="section-heading">
        <h2>Историческая стоимость счёта</h2>
        <span className="tag">По операциям</span>
      </div>
      <PeriodSelector controller={c} />
      <AnalyticsChart
        key={c.period}
        points={points}
        label="Историческая стоимость счёта"
        format={(v) => formatCurrency(v, currency)}
        loading={c.loading}
        reason={c.errors.length ? c.errors.join('; ') : a.history.reason}
      />
      <p className="caption">
        Стоимость на конец дня включает денежный остаток и бумаги по ценам закрытия в единицах акции на дату оценки. Покупки и продажи меняют состав. Максимальная глубина истории — пять лет. Выборка:{' '}
        {a.sample}.
      </p>
      {a.history.missingSymbols.length > 0 && !c.errors.length && (
        <p className="notice">
          Неполная рыночная история: {a.history.missingSymbols.join(', ')}.
          Пропущено дат: {a.history.missingDates.length}; стоимость неполного
          набора позиций не показана.
        </p>
      )}
      <Formula
        name="История счёта и денежные потоки"
        formula="A(t) = Cash(t) + Σqᵢ(t)Pᵢ(t)"
      >
        Оценка относится к концу дня UTC. Покупки и комиссии уменьшают денежный остаток, продажи и дивиденды его увеличивают. Взносы и выводы учитываются как внешние потоки. Для TWR нужны оценки на границах подпериодов. Пропущенные цены не переносятся с других дат.
      </Formula>
    </section>
  );
}
