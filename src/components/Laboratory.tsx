import { CapitalSummary } from './CapitalSummary';
import { DataQualityPanel } from './DataQualityPanel';
import { useState } from 'react';
import type { PortfolioSnapshot } from '../types';
import type { AnalyticsController } from '../analytics/usePortfolioAnalytics';
import { definitions } from '../analytics/metricDefinitions';
import { AnalyticsMetric, Formula } from './AnalyticsMetric';
import { PortfolioHistoryChart, PeriodSelector } from './PortfolioHistoryChart';
import { MonthlyReturnsHeatmap } from './MonthlyReturnsHeatmap';
import { DrawdownChart } from './DrawdownChart';
import { CorrelationMatrix } from './CorrelationMatrix';
import { BenchmarkPanel } from './BenchmarkPanel';
import { AttributionPanel } from './AttributionPanel';
import { ScenariosPanel } from './ScenariosPanel';
import { AnalyticsChart } from './AnalyticsChart';
import { RiskHorizonSelector } from './RiskHorizonSelector';
import { buildXRayInsights } from '../math/xrayInsights';
import { numeric, pct } from '../utils/analyticsFormat';
import { XRayShareModal } from './growth/XRayShareModal';
import type { ShareMetric } from './growth/shareData';
import { trackEvent } from '../analytics/events';

const tabs = [
  { id: 'xray', label: 'Диагностика' },
  { id: 'performance', label: 'Доходность' },
  { id: 'risk', label: 'Риск' },
  { id: 'diversification', label: 'Диверсификация' },
  { id: 'benchmark', label: 'Бенчмарк' },
  { id: 'attribution', label: 'Атрибуция' },
  { id: 'scenarios', label: 'Сценарии' },
];

export function Laboratory({
  snapshot,
  controller: c,
  userId = '',
  isDemo = false,
  initialTab = 'performance',
}: {
  snapshot: PortfolioSnapshot;
  controller: AnalyticsController;
  userId?: string;
  isDemo?: boolean;
  initialTab?: string;
}) {
  const [tab, setTab] = useState(initialTab);
  const [shareOpen, setShareOpen] = useState(false);
  const [volWindow, setVolWindow] = useState<20 | 60 | 252>(20);
  const [sharpeWindow, setSharpeWindow] = useState<20 | 60 | 252>(20);
  const [selectedCorrelationPeer, setSelectedCorrelationPeer] = useState('');
  const [correlationWindow, setCorrelationWindow] = useState<20 | 60 | 252>(20);
  const [scenarioWeights, setScenarioWeights] = useState<(number | null)[] | null>(null);
  const a = c.analytics;
  const [rfStatus,setRfStatus]=useState('');
  async function applyTreasuryRate(){
    const before=a.points[0]?.date ?? new Date().toISOString().slice(0,10);
    setRfStatus('Загрузка ставки…');
    try{
      const response=await fetch('/api/macro?id=DGS3MO&before='+before);
      if(!response.ok)throw new Error('Для начала периода нет доступного наблюдения FRED.');
      const series = await response.json();
      const observation = series.points.at(-1);
      if(!observation || !Number.isFinite(observation.value))throw new Error('Ставка не опубликована.');
      const ageDays = (Date.parse(before) - Date.parse(observation.date)) / 86400000;
      if (!(ageDays > 0 && ageDays <= 10)) throw new Error('Для начала периода нет ставки за предшествующие десять дней.');
      const annual=((1+observation.value/400)**4-1)*100;
      c.setRf(annual);
      setRfStatus((series.archived ? 'Архив FRED DGS3MO за ' : 'FRED DGS3MO за ')+observation.date+' · '+observation.value+'%. Эффективная ставка при квартальном реинвестировании фиксирована для расчёта.');
    }catch(error){setRfStatus(error instanceof Error?error.message:'Источник недоступен.');}
  }
  const proxySample = `${c.riskHorizon} · использовано ${a.proxy.riskWindow.returns.length} общих интервалов модели`;
  const sample = `${a.sample} · Rf ${c.rf}% · MAR ${c.mar}%`;
  const providerReason = c.errors.length ? c.errors.join('; ') : null;
  const matrixReason = providerReason ?? a.riskMatrix.reason;
  const hasMultipleHoldings = snapshot.positions.length > 1;
  const currentRiskReason = !snapshot.valuation.complete
    ? 'Нужны текущие котировки всех открытых позиций для рыночных весов.'
    : !a.matrix
      ? matrixReason
      : 'Вклад в риск математически не определён: дисперсия портфеля должна быть положительной.';
  const diversificationReason = !hasMultipleHoldings ? 'Не применяется к портфелю с одной позицией.' : currentRiskReason;
  const weights = snapshot.positions.map(p => ({
    symbol: p.symbol,
    weight: a.details[p.symbol]?.weight ?? null,
    riskContribution: a.currentRisk?.contributions.find(item => item.symbol === p.symbol)?.normalizedRC ?? null,
    marketValue: p.marketValue,
  })).sort((x, y) => (y.weight ?? -1) - (x.weight ?? -1));
  const concentrationStats = a.concentrationSummary;
  const activeCorrelationPeer = c.correlationExplorer.rows.some(row => row.symbol === selectedCorrelationPeer) || selectedCorrelationPeer === c.benchmark ? selectedCorrelationPeer : '';
  const selectedCorrelationRow = c.correlationExplorer.rows.find(row => row.symbol === activeCorrelationPeer) ?? c.correlationExplorer.rows[0] ?? null;
  const observations = buildXRayInsights({
    positions: weights,
    averagePairwiseCorrelation: a.averageCorrelation,
    currentDrawdown: a.drawdown?.current ?? null,
    maxDrawdown: a.drawdown?.max ?? null,
    riskConcentration: a.currentRisk?.riskConcentration ?? null,
    diversificationRatio: hasMultipleHoldings ? a.currentRisk?.diversificationRatio ?? null : null,
    portfolioBeta: a.currentBenchmarkRisk.beta,
    activeDrawdown: a.relativeDrawdown?.current ?? null,
    commonObservations: a.riskMatrix.commonObservations,
    requiredObservations: a.riskMatrix.required,
    pnlContributions: a.pnl.map(item => ({ symbol: item.symbol, unrealizedPnL: item.unrealizedPnL })),
  });
  const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? 'Недостаточно данных' : new Intl.NumberFormat('ru-RU', { style: 'currency', currency: snapshot.portfolio.base_currency, maximumFractionDigits: 0 }).format(value);
  const shareMetrics: ShareMetric[] = [
    { label: 'Доходность счёта', value: pct(a.performance.twr) },
    { label: 'Волатильность модели', value: pct(a.proxy.volatility) },
    { label: 'Максимальная просадка счёта', value: pct(a.drawdown?.max) },
    { label: `Бета · ${c.benchmark}`, value: numeric(a.currentBenchmarkRisk.beta) },
    { label: 'Крупнейшая позиция', value: pct(concentrationStats?.largestPositionWeight) },
    { label: 'Коэффициент диверсификации', value: numeric(a.currentRisk?.diversificationRatio) },
  ];

  return (
    <>
      <section className="lab-intro">
        <div>
          <span className="eyebrow">АНАЛИТИКА ПОРТФЕЛЯ</span>
          <h2>{tab === 'xray' ? 'Диагностика портфеля' : 'Исследование портфеля'}</h2>
          <p>{tab === 'xray' ? 'Что происходит внутри вашего портфеля: концентрация, риск, диверсификация и источники результата.' : 'Исследовательский центр структуры, доходности и риска портфеля.'}</p>
        </div>
      </section>
      <div className="lab-tabs" role="group" aria-label="Раздел аналитики">
        {tabs.map((t) => (
          <button
            key={t.id}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="analytics-settings">
        <label>
          Безрисковая ставка, % в год
          <input
            className="input"
            type="number"
            min="-10"
            max="100"
            step=".25"
            value={c.rf}
            onChange={(e) =>
              c.setRf(Math.max(-10, Math.min(100, Number(e.target.value))))
            }
          />
        </label>
        <div><button className="btn btn-ghost" onClick={()=>void applyTreasuryRate()}>Загрузить ставку казначейских бумаг США на 3 месяца</button>{rfStatus&&<p role="status">{rfStatus}</p>}</div>
        <label>
          Целевая доходность (MAR), % годовых
          <input
            className="input"
            type="number"
            min="-10"
            max="100"
            step=".25"
            value={c.mar}
            onChange={(e) =>
              c.setMar(Math.max(-10, Math.min(100, Number(e.target.value))))
            }
          />
        </label>
      </div>

      {(tab === 'risk' || tab === 'diversification' || tab === 'xray') && (
        <div className="section-heading">
          <div>
            <h2>Горизонт риска</h2>
            <p className="caption">Это окно определяет выборку для оценки риска текущего состава, ковариаций и корреляций. Период доходности выбирается отдельно.</p>
          </div>
          <RiskHorizonSelector controller={c} />
        </div>
      )}
      {(tab === 'attribution' || tab === 'benchmark') && <PeriodSelector controller={c} />}

      {tab === 'xray' && <>
        <section className="xray-summary">
          <div className="xray-summary-main"><span className="eyebrow">Состав портфеля</span><h2>Портфель под микроскопом</h2><p>{snapshot.positions.length} открытых позиций · данные на {new Date().toLocaleDateString('ru-RU')}</p>{!isDemo && <><strong>{snapshot.valuation.complete ? money(snapshot.accountValue ?? snapshot.portfolioValue) : 'Недостаточно данных'}</strong><small>Стоимость портфеля</small></>}</div>
          <div className="xray-summary-metrics">
            <XRayMetric explanation={definitions.twr[2]} label="Доходность счёта (TWR)" value={a.performance.twr} percent reason={a.performance.reason ?? 'Нужна непрерывная история оценок счёта с учётом операций.'} formula="TWR = ∏(1 + rₜ) − 1" sample={sample} />
            <XRayMetric label="Волатильность · текущий состав" value={a.proxy.volatility} percent reason={a.proxy.riskWindow.reason ?? (a.proxy.volatility == null ? 'Для оценки риска нужны полные веса и общие доходности активов.' : null)} formula="σₚ = √(wᵀΣw) × √252" sample={proxySample} />
            <XRayMetric explanation={definitions.sharpe[2]} label="Шарп · текущий состав" value={a.proxy.sharpe} reason={a.proxy.riskWindow.reason ?? (a.proxy.sharpe == null ? 'Шарп не определён при недостаточной или нулевой волатильности.' : null)} formula="252 × mean(rₚ − Rf,d) / σₚ,ann" sample={proxySample} />
            <XRayMetric label="Максимальная просадка счёта" value={a.drawdown?.max} percent reason={a.performance.reason ?? a.riskReason ?? 'Для оценки просадки требуется достаточная непрерывная история доходности счёта.'} formula="min(Vₜ / max(V₀…Vₜ) − 1)" sample={sample} />
            <XRayMetric label="Бета текущего состава" value={a.currentBenchmarkRisk.beta} reason={a.currentBenchmarkRisk.observations < 20 ? `Недостаточно общих интервалов с бенчмарком: ${a.currentBenchmarkRisk.observations}/20.` : null} formula="Cov(rₚ,rᵦ) / Var(rᵦ)" sample={`${a.currentBenchmarkRisk.observations} общих интервалов · ${c.benchmark}`} />
            <XRayMetric label="Максимальная просадка модели" value={a.proxy.drawdown?.max} percent reason={a.proxy.drawdownReason} formula="min(Vₜ / max(V₀…Vₜ) − 1), V₀ = 100" sample={proxySample} />
            <XRayMetric label="Коэффициент диверсификации" value={hasMultipleHoldings ? a.currentRisk?.diversificationRatio : null} reason={diversificationReason} formula="Σ(wᵢ × σᵢ) / σₚ" sample={a.matrixSample} />
            <XRayMetric label="Эффективное число позиций" value={a.concentration?.effectivePositions} reason={!a.concentration ? 'Нужны полные текущие рыночные веса.' : null} formula="1 / Σ(wᵢ²)" sample="Текущие рыночные веса" />
          </div>
        </section>
        <section className="xray-executive-actions"><button className="btn btn-primary" type="button" onClick={() => { trackEvent('share_xray_clicked', { metricCount: 6 }, userId); setShareOpen(true); }}>Поделиться Диагностика</button><span className="caption">Карточка содержит только проценты и обезличенные наблюдения.</span></section>
        <section className="xray-grid">
          <article className="card xray-concentration"><div className="section-heading"><div><h2>Концентрация портфеля</h2><p className="caption">Текущие позиции, отсортированные по рыночному весу.</p></div><span className="tag">{weights.length} позиций</span></div>
            {!snapshot.valuation.complete && <p className="notice">Для точных весов нужны текущие котировки всех открытых позиций.</p>}
            <div className="xray-highlights"><div><span>Крупнейшая позиция</span><b>{concentrationStats?.largestPositionWeight == null ? 'Недостаточно данных' : pct(concentrationStats.largestPositionWeight)}</b></div><div><span>Доля трёх крупнейших</span><b>{concentrationStats ? pct(concentrationStats.top3Weight) : 'Недостаточно данных'}</b></div><div><span>Доля пяти крупнейших</span><b>{concentrationStats ? pct(concentrationStats.top5Weight) : 'Недостаточно данных'}</b></div><div><span>HHI</span><b>{concentrationStats?.hhi == null ? 'Недостаточно данных' : concentrationStats.hhi.toFixed(3)}</b></div></div>
            <div className="xray-bars">{weights.map(p => <div className="xray-bar-row" key={p.symbol}><b>{p.symbol}</b><div className="xray-bar-track"><i style={{ width: `${Math.max(0, Math.min(100, (p.weight ?? 0) * 100))}%` }} /></div><span>{p.weight == null ? '—' : `${(p.weight * 100).toFixed(1)}%`}</span>{!isDemo && <small>{money(p.marketValue)}</small>}</div>)}</div>
            <Formula name="HHI и эффективное число позиций" formula="HHI = Σ(wᵢ²) · Effective Holdings = 1 / HHI">Рассчитано по нормированным текущим рыночным весам. HHI близкий к 1 означает большую концентрацию.</Formula>
          </article>
          <article className="card"><div className="section-heading"><div><h2>Структура риска</h2><p className="caption">Вес позиции сравнивается с её вкладом в дисперсию портфеля.</p></div><span className="tag">{c.riskHorizon}</span></div>
            {!a.currentRisk && <p className="notice">{currentRiskReason}</p>}
            {a.currentRisk && <div className="xray-risk-list">{weights.map(p => { const rc = p.riskContribution; return <div className="xray-risk-row" key={p.symbol}><b>{p.symbol}</b><span>Вес <strong>{p.weight == null ? '—' : pct(p.weight)}</strong></span><span>Риск <strong>{rc == null ? '—' : pct(rc)}</strong></span><div className="xray-risk-bars"><i style={{ width: `${p.weight == null ? 0 : Math.min(100, Math.max(0, p.weight * 100))}%` }} /><i style={{ width: `${rc == null ? 0 : Math.min(100, Math.max(0, rc * 100))}%` }} /></div></div> })}</div>}
            <p className="caption">Сопоставлены вес позиции и доля дисперсии. Выборка: {a.matrixSample}.</p>
          </article>
            <article className="card"><h2>Диверсификация</h2><div className="xray-diversification"><div><span>Число позиций</span><b>{snapshot.positions.length}</b></div><div><span>Эффективное число позиций</span><b>{a.concentration?.effectivePositions?.toFixed(1) ?? 'Недостаточно данных'}</b></div><div><span>Средняя корреляция</span><b>{a.averageCorrelation == null ? 'Недостаточно данных' : a.averageCorrelation.toFixed(2)}</b></div><div><span>Волатильность портфеля</span><b>{a.currentRisk?.volatility == null ? 'Недостаточно данных' : pct(a.currentRisk.volatility)}</b></div><div><span>Средневзвешенная волатильность бумаг</span><b>{a.currentRisk?.weightedAverageAssetVolatility == null ? 'Недостаточно данных' : pct(a.currentRisk.weightedAverageAssetVolatility)}</b></div><div><span>Горизонт риска</span><b>{c.riskHorizon}</b></div></div>
            <Formula name="Коэффициент диверсификации" formula="DR = Σ(wᵢ × σᵢ) / σₚ">Волатильность бумаг оценивается по общему окну {c.riskHorizon}. Для ковариации используются те же даты.</Formula>
          </article>
          <article className="card"><div className="section-heading"><div><h2>Ключевые наблюдения</h2><p className="caption">Факты, рассчитанные по текущим данным портфеля.</p></div><span className="tag">По правилам</span></div>
            {observations.length ? <ul className="xray-observations">{observations.map(item => { const target = item.category === 'risk' ? 'risk' : item.category === 'diversification' ? 'diversification' : item.category === 'performance' ? 'performance' : 'attribution'; return <li key={item.id} data-severity={item.severity}><span>{item.title}</span><p>{item.message}</p><button className="text-button" type="button" onClick={() => setTab(target)}>Открыть раздел →</button></li>; })}</ul> : <p className="caption">Пороговые наблюдения не выявлены либо данных пока недостаточно.</p>}
          </article>
          <DataQualityPanel snapshot={snapshot} controller={c} />
        </section>
        <section className="card xray-shortcuts"><div className="section-heading"><div><h2>Перейти к исследованию</h2><p className="caption">Быстрый переход из сводки к аналитическим деталям.</p></div></div><div className="xray-shortcut-list">{[['risk','Вклады в риск'],['risk','Просадки'],['diversification','Корреляции'],['benchmark','Сравнить с бенчмарком'],['attribution','Открыть атрибуцию'],['scenarios','Стресс-тест'],['scenarios','Рассчитать сценарий']].map(([target,label],index)=><button key={`${target}-${index}`} className="btn btn-ghost" type="button" onClick={()=>setTab(target)}>{label}</button>)}</div></section>
      </>}

      {tab === 'performance' && a.performance.reason && !c.loading && (
        <p className="notice">{a.performance.reason}</p>
      )}
      {tab === 'risk' && a.riskReason && !c.loading && (
        <p className="notice">{providerReason ?? a.riskReason}</p>
      )}
      {tab === 'performance' && (
        <>
          <PortfolioHistoryChart
            controller={c}
            currency={snapshot.portfolio.base_currency}
          />
          <section className="card">
            <div className="analytics-metrics">
              {(
                [
                  'twr',
                  'cagr',
                  'totalReturn',
                  'bestDay',
                  'worstDay',
                  'positiveDays',
                  'negativeDays',
                ] as const
              ).map((metric) => (
                <AnalyticsMetric
                  key={metric}
                  metric={metric}
                  value={a.performance[metric]}
                  sample={sample}
                  reason={a.history.reason ?? (a.points.length < 2 ? 'Для сравнения нужны оценки минимум на две даты.' : a.performance.reason) ?? (metric === 'cagr' ? 'Для CAGR требуется минимум 30 календарных дней.' : null)}
                />
              ))}
            </div>
          </section>
          <CapitalSummary snapshot={snapshot} />
          <MonthlyReturnsHeatmap
            months={a.performance.monthly}
            loading={c.loading}
            sample={sample}
          />
        </>
      )}
      {tab === 'risk' && (
        <>
          <section className="card">
            <div className="section-heading">
              <div>
                <h2>Риск текущего состава</h2>
                <p className="caption">Модель риска применяет сегодняшние веса к историческим доходностям с поправкой на дивиденды и сплиты.</p>
              </div>
              <span className="tag">{c.riskHorizon} Глубина истории</span>
            </div>
            {a.proxy.riskWindow.reason && <p className="notice">{a.proxy.riskWindow.reason}</p>}
            <div className="analytics-metrics">
              <AnalyticsMetric metric="volatility" label="Волатильность · текущий состав" value={a.proxy.volatility} sample={`${c.riskHorizon} · ${a.proxy.riskWindow.availableObservations} общих интервалов модели`} reason={a.proxy.riskWindow.reason ?? (a.proxy.volatility == null ? 'Для оценки риска нужны полные веса и общие доходности активов.' : null)} />
              <AnalyticsMetric metric="sharpe" label="Шарп · текущий состав" value={a.proxy.sharpe} sample={`${proxySample} · Rf ${c.rf}%`} ratio reason={a.proxy.riskWindow.reason ?? (a.proxy.sharpe == null ? 'Шарп не определён при недостаточной или нулевой волатильности.' : null)} />
              <AnalyticsMetric metric="sortino" label="Сортино · текущий состав" value={a.proxy.sortino} sample={`${proxySample} · MAR ${c.mar}%`} ratio reason={a.proxy.riskWindow.reason ?? (a.proxy.sortino == null ? 'Сортино требует достаточное число доходностей ниже целевой ставки и ненулевое отклонение вниз.' : null)} />
              <AnalyticsMetric metric="var95" label="Исторический VaR 95% · текущий состав" value={a.proxy.tail?.var ?? null} sample={proxySample} reason={a.proxy.riskWindow.reason ?? (a.proxy.riskWindow.availableObservations < 60 ? 'Для исторического VaR 95% нужно минимум 60 наблюдений.' : null)} />
              <AnalyticsMetric metric="es95" label="Средний убыток в хвосте (ES 95%) · текущий состав" value={a.proxy.tail?.es ?? null} sample={proxySample} reason={a.proxy.riskWindow.reason ?? (a.proxy.riskWindow.availableObservations < 60 ? 'Для ES 95% требуется минимум 60 наблюдений.' : null)} />
              <AnalyticsMetric metric="beta" label="Бета · текущий состав" value={a.currentBenchmarkRisk.beta} sample={`${a.currentBenchmarkRisk.observations} общих наблюдений · ${c.benchmark}`} ratio reason={a.currentBenchmarkRisk.observations < 20 ? `Недостаточно общих интервалов с бенчмарком: ${a.currentBenchmarkRisk.observations}/20 общих наблюдений.` : null} />
              <AnalyticsMetric metric="benchmarkCorrelation" label="Корреляция · Бенчмарк" value={a.currentBenchmarkRisk.correlation} sample={`${a.currentBenchmarkRisk.observations} общих наблюдений · ${c.benchmark}`} ratio reason={a.currentBenchmarkRisk.observations < 20 ? `Недостаточно общих интервалов с бенчмарком: ${a.currentBenchmarkRisk.observations}/20 общих наблюдений.` : null} />
              <AnalyticsMetric metric="diversificationRatio" value={hasMultipleHoldings ? a.currentRisk?.diversificationRatio : null} sample={a.matrixSample} ratio reason={!hasMultipleHoldings ? diversificationReason : !a.currentRisk ? currentRiskReason : null} />
              <XRayMetric label="Концентрация риска" value={a.currentRisk?.riskConcentration} reason={!a.currentRisk ? currentRiskReason : null} formula="Σ(RCᵢ%²)" sample={a.matrixSample} />
              <AnalyticsMetric metric="maxDrawdown" label="Максимальная просадка модели" value={a.proxy.drawdown?.max ?? null} sample={proxySample} reason={a.proxy.drawdownReason} />
              <AnalyticsMetric metric="currentDrawdown" label="Текущая просадка модели" value={a.proxy.drawdown?.current ?? null} sample={proxySample} reason={a.proxy.drawdownReason} />
            </div>
            <Formula name="Модель текущего состава" formula="rₚ,t = Σ wᵢ,current × rᵢ,t; σₚ = √(wᵀΣw)">Для 20D, 60D и 1Y берутся последние общие исторические интервалы доходностей активов. Требуется минимум 20 наблюдений; никакие сделки или исторические количества портфеля не моделируются.</Formula>
          </section>
          <section className="card">
            <div className="section-heading"><div><h2>Риск и доходность счёта</h2><p className="caption">Расчёт по истории операций и оценок счёта за период {c.period}.</p></div><span className="tag">История счёта</span></div>
            {a.riskReason && !c.loading ? <div className="notice actual-risk-empty"><strong>Фактическая история пока недостаточна</strong><span>{a.riskReason} Риск текущего состава выше рассчитан по историческим данным активов.</span></div> : <div className="analytics-metrics">
              {(['volatility', 'sharpe', 'sortino', 'calmar', 'var95', 'es95','var99','es99'] as const).map(metric => <AnalyticsMetric key={metric} metric={metric} label={`${metric === 'volatility' ? 'Волатильность' : metric === 'sharpe' ? 'Шарп' : metric === 'sortino' ? 'Сортино' : metric === 'calmar' ? 'Калмар' : metric === 'var95' ? 'VaR 95%' : metric === 'var99' ? 'VaR 99%' : metric === 'es99' ? 'Средний убыток в хвосте (ES 99%)' : 'Средний убыток в хвосте (ES 95%)'} · счёт`} value={a.risk[metric]} sample={a.riskSample} ratio={['sharpe', 'sortino', 'calmar'].includes(metric)} reason={metric==='var99'||metric==='es99'?'Нужно 250 дневных доходностей счёта.':metric === 'var95' || metric === 'es95' ? a.tailRiskReason : metric === 'sortino' ? a.sortinoReason : metric === 'calmar' ? a.performance.reason ?? a.riskReason ?? 'Нужны определённый CAGR и ненулевая максимальная просадка.' : a.riskReason ?? (metric === 'sharpe' ? 'Нужна ненулевая волатильность счёта.' : null)} />)}
              <AnalyticsMetric metric="maxDrawdown" label="Максимальная просадка счёта" value={a.drawdown?.max ?? null} sample={sample} reason={a.performance.reason ?? a.riskReason} />
              <AnalyticsMetric metric="currentDrawdown" label="Текущая просадка счёта" value={a.drawdown?.current ?? null} sample={sample} reason={a.performance.reason ?? a.riskReason} />
            </div>}
          </section>
          <section className="card">
            <div className="section-heading"><div><h2>Распределение риска</h2><p className="caption">Вклад каждой позиции в годовую волатильность за {c.riskHorizon}.</p></div><span className="tag">Сумма долей риска {a.currentRisk ? pct(a.currentRisk.normalizedRiskContributionSum) : '—'}</span></div>
            {!a.currentRisk && <p className="notice">{currentRiskReason}</p>}
            {a.currentRisk && <>
              <div className="risk-budget-summary"><div><span>Крупнейший источник риска</span><b>{a.currentRisk.largestRiskContributor?.symbol ?? '—'} · {a.currentRisk.largestRiskContributor ? pct(a.currentRisk.largestRiskContributor.contribution) : '—'}</b></div><div><span>Доля риска трёх крупнейших источников</span><b>{pct(a.currentRisk.top3RiskContribution)}</b></div><div><span>Концентрация риска · Σ(RC%²)</span><b>{numeric(a.currentRisk.riskConcentration)}</b></div></div>
              <div className="risk-budget-legend"><span><i /> Вес</span><span><i /> Вклад в риск, %</span></div>
              <div className="risk-budget-list">{a.currentRisk.contributions.map(item => <div className="risk-budget-row" key={item.symbol}><b>{item.symbol}</b><div className="risk-budget-bars" title={`${item.symbol}: Вес ${pct(item.weight)} · Вклад в риск ${pct(item.normalizedRC)}`}><i style={{ width: `${Math.min(100, Math.abs(item.weight) * 100)}%` }} /><i style={{ width: `${Math.min(100, Math.abs(item.normalizedRC) * 100)}%`, background: item.normalizedRC < 0 ? 'var(--negative)' : undefined }} /></div><span>{pct(item.weight)}</span><strong>{pct(item.normalizedRC)}</strong></div>)}</div>
              <div className="table-scroll"><table><thead><tr><th>Актив</th><th>Вес</th><th>Волатильность бумаги</th><th>MCRᵢ</th><th>RCᵢ</th><th>RC %</th><th>Доля риска / вес</th></tr></thead><tbody>{a.currentRisk.contributions.map(item => <tr key={item.symbol}><td>{item.symbol}</td><td>{pct(item.weight)}</td><td>{pct(item.assetVolatility)}</td><td>{pct(item.mcr)}</td><td>{pct(item.rc)}</td><td>{pct(item.normalizedRC)}</td><td>{item.riskWeightRatio == null ? 'Недостаточно данных' : numeric(item.riskWeightRatio)}</td></tr>)}</tbody></table></div>
              <Formula name="Распределение риска" formula="MCRᵢ=(Σw)ᵢ/σₚ; RCᵢ=wᵢ×MCRᵢ; normalized RCᵢ=RCᵢ/σₚ">Сумма долей риска близка к 100%. У хеджирующей позиции вклад может быть отрицательным. Концентрация риска равна сумме квадратов долей.</Formula>
            </>}
          </section>
          <DrawdownChart analytics={a} loading={c.loading} />
          <section className="card">
            <div className="section-heading">
              <div><h2>Скользящая волатильность</h2><p className="caption">Скользящая оценка по доходностям счёта за период {c.period}.</p></div>
              <PeriodSelector controller={c} />
            </div>
            <div className="chart-periods" aria-label="Окно волатильности">
              {([20, 60, 252] as const).map((n) => (
                <button key={n} aria-pressed={volWindow === n} onClick={() => setVolWindow(n)}>{n}D</button>
              ))}
            </div>
            <AnalyticsChart key={`vol-${volWindow}-${c.period}`} points={a.rolling.volatility[volWindow]} label="Скользящая волатильность" format={pct} loading={c.loading} reason={providerReason ?? a.riskReason} />
            <Formula name="Окно волатильности" formula="σ_window = stdev_sample(r_window) × √252">
              Нужно полное окно из {volWindow} дневных доходностей подряд. Окно с разрывом пропускается. Выборка: {sample}.
            </Formula>
          </section>
          <section className="card">
            <h2>Скользящий Шарп</h2>
            <div className="chart-periods" aria-label="Окно Шарп">
              {([20, 60, 252] as const).map((n) => (
                <button key={n} aria-pressed={sharpeWindow === n} onClick={() => setSharpeWindow(n)}>{n}D</button>
              ))}
            </div>
            <AnalyticsChart key={`sharpe-${sharpeWindow}-${c.period}`} points={a.rolling.sharpe[sharpeWindow]} label="Скользящий Шарп" format={(v) => v.toFixed(2)} loading={c.loading} reason={providerReason ?? a.riskReason} />
            <Formula name="Окно Шарп" formula="Sharpe=(252×mean(r)−Rf_annual)/σ_annual">
              Полное окно {sharpeWindow} чистых доходностей, Rf {c.rf}% в год. При нулевой волатильности участок недоступен. Данные: {sample}.
            </Formula>
          </section>
        </>
      )}
      {tab === 'diversification' && (
        <>
          <section className="card">
            <div className="section-heading"><div><h2>Диверсификация портфеля</h2><p className="caption">Распределение капитала и концентрация вклада позиций в риск · {c.riskHorizon}.</p></div><span className="tag">{c.riskHorizon}</span></div>
            <div className="analytics-metrics">
              <XRayMetric label="Текущие позиции" value={snapshot.positions.length} formula="Количество открытых позиций" sample="Текущий портфель" />
              <XRayMetric label="Эффективное число позиций" value={a.concentration?.effectivePositions} formula="1 / Σ(wᵢ²)" sample="Текущие рыночные веса" />
              <AnalyticsMetric metric="diversificationRatio" value={hasMultipleHoldings ? a.currentRisk?.diversificationRatio : null} sample={a.matrixSample} ratio reason={!hasMultipleHoldings ? diversificationReason : !a.currentRisk ? currentRiskReason : null} />
              <AnalyticsMetric metric="averageCorrelation" value={a.averageCorrelation} sample={a.matrixSample} ratio reason={!a.matrix ? matrixReason : null} />
              <XRayMetric label="Вес крупнейшей позиции" value={a.concentrationSummary?.largestPositionWeight} percent formula="max(wᵢ)" sample="Текущие рыночные веса" />
              <XRayMetric label="Доля трёх крупнейших" value={a.concentrationSummary?.top3Weight} percent formula="Σ веса трёх крупнейших позиций" sample="Текущие рыночные веса" />
              <XRayMetric label="Крупнейший источник риска" value={a.currentRisk?.largestRiskContributor?.contribution} percent reason={!a.currentRisk ? currentRiskReason : null} formula="max(normalized RCᵢ)" sample={a.matrixSample} />
              <XRayMetric label="Волатильность портфеля" value={a.currentRisk?.volatility} percent reason={!a.currentRisk ? currentRiskReason : null} formula="√(wᵀΣw)" sample={a.matrixSample} />
              <XRayMetric label="Средневзвешенная волатильность бумаг" value={a.currentRisk?.weightedAverageAssetVolatility} percent reason={!a.currentRisk ? currentRiskReason : null} formula="Σ(wᵢ × σᵢ)" sample={a.matrixSample} />
            </div>
          </section>
          <section className="card">
            {!a.matrix && <p className="notice">{matrixReason}</p>}
            <div className="analytics-metrics">
              <AnalyticsMetric metric="covarianceVol" value={a.currentRisk?.volatility} sample={a.matrixSample} reason={!a.currentRisk ? currentRiskReason : null} />
              <AnalyticsMetric metric="diversificationRatio" value={hasMultipleHoldings ? a.currentRisk?.diversificationRatio : null} sample={a.matrixSample} ratio reason={!hasMultipleHoldings ? diversificationReason : !a.currentRisk ? currentRiskReason : null} />
              <AnalyticsMetric metric="averageCorrelation" value={a.averageCorrelation} sample={a.matrixSample} ratio reason={!a.matrix ? matrixReason : null} />
              <AnalyticsMetric metric="hhi" value={a.concentration?.hhi} sample="текущие рыночные веса" ratio />
              <AnalyticsMetric metric="effectivePositions" value={a.concentration?.effectivePositions} sample="текущие рыночные веса" ratio />
            </div>
          </section>
          <section className="card correlation-explorer">
            <div className="section-heading"><div><h2>Корреляции позиций</h2><p className="caption">Корреляции за выбранное окно риска и их изменения по парам активов.</p></div><label>Выбранный актив<select className="input" value={c.selectedCorrelationAsset} onChange={event => { c.setSelectedCorrelationAsset(event.target.value); setSelectedCorrelationPeer(''); }}>{snapshot.positions.map(position => <option key={position.symbol} value={position.symbol}>{position.symbol}</option>)}</select></label></div>
            {!a.matrix || !hasMultipleHoldings ? <p className="notice">{hasMultipleHoldings ? matrixReason : 'Для попарных корреляций нужны хотя бы две позиции.'}</p> : <>
              <div className="risk-budget-summary"><div><span>Взвешенная корреляция</span><b>{numeric(a.weightedCorrelation)}</b></div><div><span>Наибольшая корреляция</span><b>{c.correlationExplorer.highest ? `${c.correlationExplorer.highest.symbol} · ${numeric(c.correlationExplorer.highest.value)}` : 'Недостаточно данных'}</b></div><div><span>Наименьшая корреляция</span><b>{c.correlationExplorer.lowest ? `${c.correlationExplorer.lowest.symbol} · ${numeric(c.correlationExplorer.lowest.value)}` : 'Недостаточно данных'}</b></div><div><span>Бенчмарк · {c.benchmark}</span><b>{c.correlationExplorer.benchmark?.value == null ? 'Недостаточно данных' : numeric(c.correlationExplorer.benchmark.value)}</b></div></div>
              <div className="table-scroll"><table><thead><tr><th>Пара</th><th>Корреляция</th><th>Наблюдения</th><th>Динамика</th></tr></thead><tbody>{c.correlationExplorer.rows.map(row => <tr key={row.symbol}><td>{c.selectedCorrelationAsset} / {row.symbol}</td><td>{row.value == null ? 'Недостаточно данных' : numeric(row.value)}</td><td>{row.observations}</td><td><button className="btn btn-ghost" aria-pressed={activeCorrelationPeer === row.symbol || (!activeCorrelationPeer && selectedCorrelationRow?.symbol === row.symbol)} onClick={() => setSelectedCorrelationPeer(row.symbol)}>Открыть</button></td></tr>)}{c.correlationExplorer.benchmark && <tr><td>{c.selectedCorrelationAsset} / {c.benchmark}</td><td>{c.correlationExplorer.benchmark.value == null ? 'Недостаточно данных' : numeric(c.correlationExplorer.benchmark.value)}</td><td>{c.correlationExplorer.benchmark.observations}</td><td><button className="btn btn-ghost" aria-pressed={activeCorrelationPeer === c.benchmark} onClick={() => setSelectedCorrelationPeer(c.benchmark)}>Открыть</button></td></tr>}</tbody></table></div>
              <div className="chart-periods" aria-label="Окно скользящей корреляции">{([20, 60, 252] as const).map(n => <button key={n} aria-pressed={correlationWindow === n} onClick={() => setCorrelationWindow(n)}>{n}D</button>)}</div>
              <AnalyticsChart points={(activeCorrelationPeer === c.benchmark ? c.correlationExplorer.benchmark?.rolling[correlationWindow] ?? [] : selectedCorrelationRow?.rolling[correlationWindow] ?? []).map(point => ({ ...point, caption: `${correlationWindow}D · ${point.observations} observations` }))} label={`Скользящая корреляция ${c.selectedCorrelationAsset} / ${activeCorrelationPeer || selectedCorrelationRow?.symbol || 'asset'}`} format={numeric} loading={c.loading} reason={`Недостаточно ${correlationWindow} общих последовательных наблюдений для скользящей корреляции.`} />
              <Formula name="Корреляции позиций" formula="ρ(A,B)=Cov(RA,RB)/(σAσB)">Текущая корреляция рассчитана по общим наблюдениям за окно {c.riskHorizon} ({a.riskMatrix.commonObservations} наблюдений). Скользящая корреляция использует {correlationWindow} точных общих последовательных дневных интервалов; пропуски не заполняются.</Formula>
            </>}
          </section>
          <CorrelationMatrix matrix={a.matrix} loading={c.loading} reason={matrixReason} />
          <section className="card">
            <div className="section-heading"><h2>Вклад в риск текущего состава</h2><span className="tag">{c.riskHorizon}</span></div>
            {!a.currentRisk && <p className="notice">{currentRiskReason}</p>}
            <div className="table-scroll">
              <table>
                <thead><tr><th>Актив</th><th>Вес</th><th>Доля дисперсии</th><th>MCR = (Σw)ᵢ</th><th>RC = wᵢMCRᵢ</th></tr></thead>
                <tbody>
                  {a.currentRisk?.contributions.map((item) => (
                    <tr key={item.symbol}>
                      <td>{item.symbol}</td><td>{pct(item.weight)}</td><td>{pct(item.fraction)}</td><td>{item.marginal.toFixed(6)}</td><td>{item.absolute.toFixed(6)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Formula name="Вклады в дисперсию" formula="σp²=w′Σw; MCRᵢ=(Σw)ᵢ; RCᵢ=wᵢMCRᵢ; shareᵢ=RCᵢ/σp²">
              Годовая матрица ковариаций оценена по общей выборке из последних {a.riskMatrix.required} интервалов для всех активов. Сумма компонентных вкладов равна дисперсии портфеля, а сумма их долей равна единице с учётом погрешности. У хеджирующей позиции вклад может быть отрицательным. Данные: {a.matrixSample}.
            </Formula>
          </section>
        </>
      )}
      {tab === 'attribution' && <AttributionPanel ledger={snapshot.cashLedger} analytics={a} currency={snapshot.portfolio.base_currency} positions={snapshot.positions} />}
      {tab === 'scenarios' && <ScenariosPanel snapshot={snapshot} controller={c} weights={scenarioWeights} onWeightsChange={setScenarioWeights} />}
      {tab === 'benchmark' && <BenchmarkPanel controller={c} detailed />}
      {tab !== 'xray' && <LaboratoryDataContext snapshot={snapshot} controller={c} />}
      {shareOpen && <XRayShareModal metrics={shareMetrics} insights={observations.slice(0, 3).map(item => item.message)} onClose={() => setShareOpen(false)} userId={userId} />}
    </>
  );
}

function LaboratoryDataContext({ snapshot, controller: c }: { snapshot: PortfolioSnapshot; controller: AnalyticsController }) {
  const a = c.analytics;
  const latestPriceDate = a.dataQuality.latestPriceDate;
  return <details className="card lab-data-context"><summary>Качество данных и методика <span>{c.riskHorizon} · {a.riskMatrix.commonObservations} общих наблюдений</span></summary><div className="data-quality-grid"><div><span>Окно оценки риска</span><b>{c.riskHorizon}</b></div><div><span>Наблюдения для ковариации</span><b>{a.riskMatrix.commonObservations}/{a.riskMatrix.required}</b></div><div><span>Общие интервалы с бенчмарком · {c.benchmark}</span><b>{a.currentBenchmarkRisk.observations}</b></div><div><span>Позиции с котировками</span><b>{snapshot.valuation.pricedPositions}/{snapshot.valuation.totalPositions}</b></div><div><span>Бумаги без котировок</span><b>{snapshot.valuation.unpricedSymbols.length ? snapshot.valuation.unpricedSymbols.join(', ') : 'Нет'}</b></div><div><span>Пропущенные интервалы</span><b>{a.history.missingDates.length}</b></div><div><span>Последняя дата цены</span><b>{latestPriceDate ?? 'Недостаточно данных'}</b></div><div><span>Наблюдения для оптимизации</span><b>{a.riskMatrix.matrix?.observations ?? 'Недостаточно данных'}</b></div><div><span>Проверенные исторические окна</span><b>{a.historicalReplay.map((item) => item.window).join(', ') || 'Нет данных'}</b></div></div>{!a.matrix && <p className="caption">{a.riskMatrix.reason}</p>}</details>;
}

function XRayMetric({ label, value, percent = false, explanation, reason, formula, sample }: { explanation?: string; label: string; value: number | null | undefined; percent?: boolean; reason?: string | null; formula: string; sample: string }) {
  const missing = value == null || !Number.isFinite(value);
  const unavailableReason = reason ?? 'Недостаточно данных для расчёта.';
  const display = missing ? 'Недоступно' : percent ? pct(value) : numeric(value);
  return (
    <div className="xray-summary-metric">
      <span>{label}</span>
      <b title={missing ? unavailableReason : undefined}>{display}</b>
      <small>{missing ? unavailableReason : sample}</small>
      <details className="xray-metric-details">
        <summary>Подробнее</summary>
        {explanation && <p>{explanation}</p>}
        <code>{formula}</code>
        <p>Данные: {sample}.</p>
        {missing && <p>{unavailableReason}</p>}
      </details>
    </div>
  );
}
