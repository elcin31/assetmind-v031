import { useWeightLimits } from './WeightLimits';
import { useMemo, useState } from 'react';
import type { AnalyticsController } from '../analytics/usePortfolioAnalytics';
import type { PortfolioSnapshot } from '../types';
import { efficientFrontier } from '../math/portfolioOptimization';
import { pct, numeric } from '../utils/analyticsFormat';
import { buildXRayInsights } from '../math/xrayInsights';

export function EfficientFrontierPanel({ snapshot, controller: c, onLoadWeights }: { snapshot: PortfolioSnapshot; controller: AnalyticsController; onLoadWeights: (weights: number[]) => void }) {
  const [selected, setSelected] = useState<'current' | 'minimumVariance' | 'maximumHistoricalSharpe'>('current');
  const analytics = c.analytics;
  const matrix = analytics.matrix;
  const symbols = useMemo(() => snapshot.positions.map((position) => position.symbol), [snapshot.positions]);
  const currentWeights = useMemo(() => snapshot.valuation.complete && snapshot.portfolioValue > 0
    ? snapshot.positions.map((position) => (position.marketValue ?? Number.NaN) / snapshot.portfolioValue)
    : [], [snapshot.positions, snapshot.portfolioValue, snapshot.valuation.complete]);
  const { limits, fields, feasible } = useWeightLimits(symbols);
  const result = useMemo(() => matrix && feasible
    ? efficientFrontier(symbols, currentWeights, matrix.returns.map((series) => series.map((item) => item.value)), matrix.covariance, c.rf / 100, limits)
    : null, [matrix, symbols, currentWeights, c.rf, limits, feasible]);
  const selectedPoint = result?.[selected] ?? null;
  const frontierInsights = result ? buildXRayInsights({ positions: [], averagePairwiseCorrelation: null, currentDrawdown: null, maxDrawdown: null, commonObservations: result.observations, requiredObservations: result.observations, minimumVarianceVolatility: { current: result.current.annualizedVolatility, minimumVariance: result.minimumVariance.annualizedVolatility } }).filter((item) => item.id === 'minimum-variance-risk-gap') : [];

  return <div className="lab-grid frontier-layout">
    <section className="card">
      <div className="section-heading"><div><h2>Эффективная граница</h2><p className="caption">Портфели без коротких позиций по общей выборке доходностей за окно {c.riskHorizon}.</p></div><span className="tag">По историческим данным</span></div>
      {fields}
      <p className="notice">Оптимизация описывает только историческую выборку. Прошлые доходности не определяют будущие результаты.</p>
      {snapshot.positions.length < 2 ? <p className="notice">Для построения границы нужны как минимум две позиции.</p> : !matrix ? <p className="notice">{analytics.riskMatrix.reason ?? 'Для оценки ковариаций недостаточно общих наблюдений.'}</p> : !feasible ? null : !snapshot.valuation.complete || snapshot.portfolioValue <= 0 ? <p className="notice">Для сравнения с текущим составом нужны котировки всех позиций и положительная стоимость бумаг.</p> : !result ? <p className="notice">Для доступных доходностей и ковариаций не удалось получить устойчивый допустимый портфель.</p> : <>
        <div className="frontier-chart-wrap"><FrontierChart result={result} selected={selected} onSelect={setSelected} /></div>
        <div className="frontier-specials">
          <button type="button" aria-pressed={selected === 'current'} onClick={() => setSelected('current')}><span>Текущий портфель</span><b>{pct(result.current.annualizedVolatility)} волатильности</b></button>
          <button type="button" aria-pressed={selected === 'minimumVariance'} onClick={() => setSelected('minimumVariance')}><span>Минимальная дисперсия</span><b>{pct(result.minimumVariance.annualizedVolatility)} волатильности</b></button>
          <button type="button" aria-pressed={selected === 'maximumHistoricalSharpe'} onClick={() => setSelected('maximumHistoricalSharpe')}><span>Наибольший коэффициент Шарпа</span><b>{numeric(result.maximumHistoricalSharpe.historicalSharpe)} Шарп</b></button>
        </div>
      </>}
      <p className="caption">Наблюдения: {analytics.matrixSample} · В годовом выражении: дневные средние и ковариации умножаются на 252 · Безрисковая ставка {c.rf}% годовых{result ? ` · поправка к диагонали ковариаций ε=${result.regularization.toExponential(2)}` : ''}.</p>
      {frontierInsights.map((item) => <p className="caption" key={item.id}>{item.title}: {item.message}</p>)}
    </section>
    {result && selectedPoint && <section className="card">
      <div className="section-heading"><div><h2>{selected === 'current' ? 'Текущий портфель' : selected === 'minimumVariance' ? 'Портфель минимальной дисперсии' : 'Портфель с наибольшим коэффициентом Шарпа'}</h2><p className="caption">Историческая доходность и риск выбранного состава.</p></div><button className="btn btn-ghost" type="button" onClick={() => onLoadWeights(selectedPoint.weights)}>Перенести веса в сценарий</button></div>
      <div className="analytics-metrics"><PointMetric label="Историческая доходность в годовом выражении" value={selectedPoint.annualizedReturn} format={pct} /><PointMetric label="Годовая волатильность" value={selectedPoint.annualizedVolatility} format={pct} /><PointMetric label="Исторический коэффициент Шарпа" value={selectedPoint.historicalSharpe} format={numeric} /></div>
      <div className="table-scroll"><table><thead><tr><th>Тикер</th><th>Текущий вес</th><th>Выбранный вес</th><th>Δ</th></tr></thead><tbody>{symbols.map((symbol, index) => <tr key={symbol}><th scope="row">{symbol}</th><td>{Number.isFinite(currentWeights[index]) ? pct(currentWeights[index]) : 'Недостаточно данных'}</td><td>{pct(selectedPoint.weights[index])}</td><td>{pct(selectedPoint.weights[index] - currentWeights[index])}</td></tr>)}</tbody></table></div>
      <p className="caption">Условия модели: веса неотрицательны, сумма весов равна 100%. Выбранные веса можно перенести в сценарий.</p>
    </section>}
    <section className="card"><h2>Метод</h2><p className="caption">Эффективная граница сопоставляет доходность и риск допустимых портфелей. Оптимизатор ищет веса с минимальной дисперсией методом проекции градиента и выбирает наибольший коэффициент Шарпа среди рассчитанных вариантов. При неустойчивой ковариационной матрице к диагонали прибавляется малая величина ε. Изменение выборки доходностей и ковариаций может изменить веса.</p><p className="caption">Это численное приближение по ограниченной сетке, не глобальная гарантия для непрерывного пространства весов.</p></section>
  </div>;
}

function PointMetric({ label, value, format }: { label: string; value: number | null; format: (value: number) => string }) {
  return <div className="analytics-metric"><span>{label}</span><strong>{value == null || !Number.isFinite(value) ? 'Недостаточно данных' : format(value)}</strong></div>;
}

function FrontierChart({ result, selected, onSelect }: { result: NonNullable<ReturnType<typeof efficientFrontier>>; selected: string; onSelect: (value: 'current' | 'minimumVariance' | 'maximumHistoricalSharpe') => void }) {
  const width = 720; const height = 300; const pad = { left: 65, right: 24, top: 20, bottom: 50 };
  const points = result.points;
  const xMin = Math.min(...points.map((point) => point.annualizedVolatility));
  const xMax = Math.max(...points.map((point) => point.annualizedVolatility));
  const yMin = Math.min(...points.map((point) => point.annualizedReturn));
  const yMax = Math.max(...points.map((point) => point.annualizedReturn));
  const x = (value: number) => pad.left + ((value - xMin) / Math.max(xMax - xMin, 1e-12)) * (width - pad.left - pad.right);
  const y = (value: number) => height - pad.bottom - ((value - yMin) / Math.max(yMax - yMin, 1e-12)) * (height - pad.top - pad.bottom);
  const path = points.map((point, index) => `${index ? 'L' : 'M'} ${x(point.annualizedVolatility)} ${y(point.annualizedReturn)}`).join(' ');
  const marks = [
    { id: 'current' as const, point: result.current, label: 'Текущий портфель' },
    { id: 'minimumVariance' as const, point: result.minimumVariance, label: 'Минимальная дисперсия' },
    { id: 'maximumHistoricalSharpe' as const, point: result.maximumHistoricalSharpe, label: 'Наибольший коэффициент Шарпа' },
  ];
  return <svg className="frontier-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Эффективная граница: годовая доходность и волатильность">
    <line x1={pad.left} y1={height-pad.bottom} x2={width-pad.right} y2={height-pad.bottom} className="frontier-axis" />
    <line x1={pad.left} y1={pad.top} x2={pad.left} y2={height-pad.bottom} className="frontier-axis" />
    <path d={path} className="frontier-path" />
    {points.map((point,index)=><circle key={`${index}-${point.annualizedReturn}`} cx={x(point.annualizedVolatility)} cy={y(point.annualizedReturn)} r="3" className="frontier-dot"><title>{`Доходность ${pct(point.annualizedReturn)} · Волатильность ${pct(point.annualizedVolatility)} · Шарп ${numeric(point.historicalSharpe)}`}</title></circle>)}
    {marks.map(({id,point,label})=><g key={id} role="button" tabIndex={0} aria-label={label} onClick={()=>onSelect(id)} onKeyDown={(event)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(id);}}} className={`frontier-mark ${selected===id?'selected':''}`}><circle cx={x(point.annualizedVolatility)} cy={y(point.annualizedReturn)} r="7"><title>{`${label}: Доходность ${pct(point.annualizedReturn)} · Волатильность ${pct(point.annualizedVolatility)} · Шарп ${numeric(point.historicalSharpe)}`}</title></circle></g>)}
    <text x={width/2} y={height-8} textAnchor="middle">Годовая волатильность</text>
    <text x="14" y={height/2} transform={`rotate(-90 14 ${height/2})`} textAnchor="middle">Историческая доходность в годовом выражении</text>
  </svg>;
}
