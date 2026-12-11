import type { PortfolioAnalytics } from '../math/analytics';
import { historicalStressWindows } from '../math/historicalStress';
import { Formula } from './AnalyticsMetric';
import { pct } from '../utils/analyticsFormat';
import './core-p2.css';

function dateRange(start: string, end: string) {
  const format = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString('ru-RU');
  return start === end ? format(end) : `${format(start)} — ${format(end)}`;
}

export function PortfolioIntelligencePanel({ analytics: a }: { analytics: PortfolioAnalytics }) {
  const stress = historicalStressWindows(a.proxy.returns, [1, 5, 20, 63]);

  return (
    <>
      <section className="card intelligence-card">
        <div className="section-heading">
          <div>
            <h2>Исторические стресс-периоды текущего состава</h2>
            <p className="caption">Худшие непрерывные интервалы для текущего состава по историческим ценам с учётом дивидендов и сплитов.</p>
          </div>
          <span className="tag">{a.proxy.returns.length} интервалов модели</span>
        </div>
        {!stress.length && <p className="notice">Для оценки худшего периода не хватает непрерывной общей истории текущих бумаг.</p>}
        {!!stress.length && <div className="stress-grid">{stress.map((item) => <div key={item.window}>
          <span>Худший результат за {item.window}D</span>
          <b className={item.return < 0 ? 'negative' : 'positive'}>{pct(item.return)}</b>
          <small>{dateRange(item.startDate, item.endDate)}</small>
        </div>)}</div>}
        <Formula name="Худшая доходность по скользящим окнам" formula="R₍t,w₎ = Πₖ₌₁ʷ(1+rₖ) − 1;  stress_w = minₜ R₍t,w₎">
          В расчёт входят только последовательные интервалы без пропусков. Модель оценивает сегодняшний состав на исторических данных по всей доступной выборке.
        </Formula>
      </section>
    </>
  );
}
