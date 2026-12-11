import { SectorTable } from './SectorTable';
import { AnalyticsChart } from './AnalyticsChart';
import { ResultBridge } from './ResultBridge';
import { useMemo, useState } from 'react';
import type { PortfolioAnalytics } from '../math/analytics';
import type { Position, CashLedgerSummary } from '../types';
import { formatCurrency } from '../utils/format';
import { numeric, pct } from '../utils/analyticsFormat';
import { Formula } from './AnalyticsMetric';

type SortKey = 'symbol' | 'marketValue' | 'weight' | 'realizedPnL' | 'unrealizedPnL' | 'totalPnL' | 'positionReturn' | 'returnContribution' | 'riskContribution' | 'beta' | 'correlation';

export function AttributionPanel({
  analytics: a,
  currency,
  positions, ledger,
}: {
  analytics: PortfolioAnalytics;
  currency: string;
  positions: Position[]; ledger?:CashLedgerSummary;
}) {
  const [source,setSource] = useState('');
  const activeSource = a.contributions.some(r=>r.symbol===source)?source:a.contributions[0]?.symbol;
  const [sort, setSort] = useState<{ key: SortKey; direction: 1 | -1 }>({ key: 'totalPnL', direction: -1 });
  const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? 'Недостаточно данных' : formatCurrency(value, currency);
  const pnlTotals = useMemo(() => {
    const sum = (key: 'realizedPnL' | 'unrealizedPnL' | 'totalPnL') => {
      if (!a.pnl.length || a.pnl.some((item) => item[key] === null || !Number.isFinite(item[key]))) return null;
      const result = a.pnl.reduce((total, item) => total + item[key]!, 0);
      return Number.isFinite(result) ? result : null;
    };
    return { realized: sum('realizedPnL'), unrealized: sum('unrealizedPnL'), total: sum('totalPnL') };
  }, [a.pnl]);
  const rows = useMemo(() => {
    const bySymbol = new Map(positions.map((position) => [position.symbol, position]));
    const returns = new Map(a.contributions.map((item) => [item.symbol, item.value]));
    const values = a.pnl.map((item) => {
      const position = bySymbol.get(item.symbol);
      const detail = a.details[item.symbol];
      return {
        symbol: item.symbol,
        marketValue: position?.marketValue ?? null,
        weight: detail?.weight ?? null,
        realizedPnL: item.realizedPnL,
        unrealizedPnL: item.unrealizedPnL,
        totalPnL: item.totalPnL,
        positionReturn: detail?.positionReturn ?? null,
        returnContribution: returns.get(item.symbol) ?? null,
        riskContribution: detail?.riskContribution ?? null,
        beta: detail?.beta ?? null,
        correlation: detail?.correlation ?? null,
        barWidth: item.barWidth,
      };
    });
    return values.sort((left, right) => {
      const l = left[sort.key]; const r = right[sort.key];
      if (typeof l === 'string' && typeof r === 'string') return l.localeCompare(r) * sort.direction;
      return ((typeof r === 'number' && Number.isFinite(r) ? r : -Infinity) - (typeof l === 'number' && Number.isFinite(l) ? l : -Infinity)) * sort.direction;
    });
  }, [a.contributions, a.details, a.pnl, positions, sort]);
  const ranked = a.pnl.filter((item) => item.totalPnL !== null && Number.isFinite(item.totalPnL));
  const contributors = [...ranked].filter((item) => item.totalPnL! > 0).sort((x, y) => y.totalPnL! - x.totalPnL!).slice(0, 3);
  const detractors = [...ranked].filter((item) => item.totalPnL! < 0).sort((x, y) => x.totalPnL! - y.totalPnL!).slice(0, 3);
  const updateSort = (key: SortKey) => setSort((current) => ({ key, direction: current.key === key ? current.direction === 1 ? -1 : 1 : -1 }));

  return (
    <div className="lab-grid attribution-lab">
      <section className="card attribution-overview">
        <div className="section-heading"><div><h2>Атрибуция результата</h2><p className="caption">Результат по сделкам и открытым позициям за всё время по средневзвешенной себестоимости.</p></div><span className="tag">За всё время</span></div>
        <div className="analytics-metrics">
          <AttributionMetric label="Результат по бумагам" value={pnlTotals.total} money={money} />
          <AttributionMetric label="Реализованный результат" value={pnlTotals.realized} money={money} />
          <AttributionMetric label="Нереализованный результат" value={pnlTotals.unrealized} money={money} />
        </div>
        <ResultBridge realized={pnlTotals.realized} unrealized={pnlTotals.unrealized} ledger={ledger} currency={currency} />
      </section>
      <section className="card"><h2>Накопленный вклад в доходность</h2>
        <p>Дневной вклад источника — его денежный результат относительно стоимости счёта на начало интервала. Для накопленного вклада каждый дневной вклад умножается на индекс доходности в начале интервала.</p>
        <p>Период: {a.sample}. Дневных точек со сверенными вкладами: {a.contributionSeries.length}.</p>
        {activeSource && a.contributionSeries.length > 0 ? <><label>Источник <select className="input" value={activeSource} onChange={e=>setSource(e.target.value)}>{a.contributions.map(row=><option key={row.symbol}>{row.symbol}</option>)}</select></label><AnalyticsChart label={activeSource} format={pct} points={a.contributionSeries.map(p=>({date:p.date,value:p.values[activeSource] ?? 0}))}/></> :
          <p>{a.contributionReason ?? 'Для дневного графика нужна сверка результата по каждому источнику с доходностью счёта за тот же интервал.'}</p>}
      </section>
      <SectorTable title="Вклад секторов за всё время" currency={currency} valuation={false} rows={a.pnl.every(p=>p.totalPnL!==null)?a.pnl.map(p=>({symbol:p.symbol,value:p.totalPnL!})):[]}/>
      <section className="card attribution-ranking-grid">
        <Ranking title="Крупнейшие источники прибыли" rows={contributors} money={money} positive />
        <Ranking title="Крупнейшие источники убытка" rows={detractors} money={money} />
        <div><h2>Крупнейшие источники риска</h2>{[...positions].sort((x, y) => (a.details[y.symbol]?.riskContribution ?? -Infinity) - (a.details[x.symbol]?.riskContribution ?? -Infinity)).slice(0, 3).map((position) => <div className="metric-row" key={position.symbol}><span>{position.symbol}</span><b>{a.details[position.symbol]?.riskContribution == null ? 'Недостаточно данных' : pct(a.details[position.symbol].riskContribution!)}</b></div>)}</div>
      </section>
      <section className="card">
        <div className="section-heading"><div><h2>Вклад по позициям</h2><p className="caption">Денежный результат показан за всё время сделок, вклад в доходность — за выбранный период, доля риска — для текущего состава.</p></div><span className="tag">{a.pnl.length} позиций за время операций</span></div>
        {!a.pnl.length ? <p className="empty">Нет операций для атрибуции.</p> : <div className="table-scroll attribution-table-scroll"><table className="attribution-table"><thead><tr>
          {([['symbol','Тикер'],['marketValue','Рыночная стоимость'],['weight','Вес'],['realizedPnL','Реализованный результат'],['unrealizedPnL','Нереализованный результат'],['totalPnL','Результат по бумагам'],['positionReturn','Доходность позиции, %'],['returnContribution','Вклад в доходность'],['riskContribution','Вклад в риск, %'],['beta','Бета'],['correlation','Корреляция']] as [SortKey,string][]).map(([key,label]) => <th key={key}><button className="table-sort" type="button" aria-label={`Сортировать по ${label}`} onClick={() => updateSort(key)}>{label}{sort.key === key ? sort.direction === 1 ? ' ↑' : ' ↓' : ''}</button></th>)}
        </tr></thead><tbody>{rows.map((row) => <tr key={row.symbol}><th scope="row">{row.symbol}</th><td>{money(row.marketValue)}</td><td>{row.weight == null ? 'Недостаточно данных' : pct(row.weight)}</td><td>{money(row.realizedPnL)}</td><td>{money(row.unrealizedPnL)}</td><td className={row.totalPnL === null ? '' : row.totalPnL < 0 ? 'negative' : 'positive'}>{money(row.totalPnL)}</td><td>{row.positionReturn == null ? 'Недостаточно данных' : pct(row.positionReturn)}</td><td>{row.returnContribution == null ? 'Недостаточно данных' : pct(row.returnContribution)}</td><td>{row.riskContribution == null ? 'Недостаточно данных' : pct(row.riskContribution)}</td><td>{row.beta == null ? 'Недостаточно данных' : numeric(row.beta)}</td><td>{row.correlation == null ? 'Недостаточно данных' : numeric(row.correlation)}</td></tr>)}</tbody></table></div>}
        <Formula name="Денежный результат, вклад в доходность и риск" formula="PnLᵢ=Realizedᵢ+Unrealizedᵢ · Cᵢ=ΣₜWₜ₋₁wᵢ,ₜ₋₁rᵢ,ₜ · RC%ᵢ=RCᵢ/σₚ">Денежный результат по бумагам рассчитан по средневзвешенной себестоимости. Процентные вклады связываются по периодам. Вклад в риск отражает долю риска при текущих весах. {a.contributionReason ?? `Вклад в доходность за период ${a.sample}.`}</Formula>
      </section>
    </div>
  );
}

function AttributionMetric({ label, value, money }: { label: string; value: number | null; money: (value: number | null) => string }) {
  return <div className="analytics-metric"><span>{label}</span><strong>{money(value)}</strong></div>;
}

function Ranking({ title, rows, money, positive = false }: { title: string; rows: { symbol: string; totalPnL: number | null; barWidth: number }[]; money: (value: number | null) => string; positive?: boolean }) {
  return <div><h2>{title}</h2>{!rows.length ? <p className="caption">Нет позиций с таким знаком P&amp;L.</p> : rows.map((item) => <div className="attribution-row" key={item.symbol}><div className="metric-row"><b>{item.symbol}</b><strong className={positive ? 'positive' : 'negative'}>{money(item.totalPnL)}</strong></div><div className="contribution-track"><i style={{ width: `${item.barWidth}%`, background: positive ? 'var(--positive)' : 'var(--negative)' }} /></div></div>)}</div>;
}
