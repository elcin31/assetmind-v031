import { historicalStressWindows } from '../math/historicalStress';
import { useState } from 'react';
import type { PortfolioSnapshot } from '../types';
import type { AnalyticsController } from '../analytics/usePortfolioAnalytics';
import { scenarioPreset, scenarioValue, type ScenarioPreset } from '../math/scenarios';
import { Formula } from './AnalyticsMetric';
import { WhatIfPanel } from './WhatIfPanel';
import { EfficientFrontierPanel } from './EfficientFrontierPanel';
import { pct } from '../utils/analyticsFormat';
import { formatCurrency } from '../utils/format';
import { buildXRayInsights } from '../math/xrayInsights';

const sections = [
  { id: 'stress', label: 'Стресс-тест' },
  { id: 'replay', label: 'Исторический сценарий' },
  { id: 'whatif', label: 'Модельный портфель' },
  { id: 'frontier', label: 'Эффективная граница' },
] as const;

export function ScenariosPanel({ snapshot, controller, weights, onWeightsChange }: { snapshot: PortfolioSnapshot; controller: AnalyticsController; weights: (number | null)[] | null; onWeightsChange: (weights: (number | null)[]) => void }) {
  const [section, setSection] = useState<(typeof sections)[number]['id']>('stress');
  return <div className="scenario-lab">
    <div className="scenario-tabs" role="group" aria-label="Виды сценариев">{sections.map((item) => <button key={item.id} type="button" aria-pressed={section === item.id} onClick={() => setSection(item.id)}>{item.label}</button>)}</div>
    {section === 'stress' && <StressTestPanel snapshot={snapshot} />}
    {section === 'replay' && <HistoricalReplayPanel snapshot={snapshot} controller={controller} />}
    {section === 'whatif' && <WhatIfPanel snapshot={snapshot} controller={controller} weights={weights} onWeightsChange={onWeightsChange} />}
    {section === 'frontier' && <EfficientFrontierPanel snapshot={snapshot} controller={controller} onLoadWeights={(nextWeights) => { onWeightsChange(nextWeights); setSection('whatif'); }} />}
  </div>;
}

function StressTestPanel({ snapshot }: { snapshot: PortfolioSnapshot }) {
  const symbols = snapshot.positions.map((position) => position.symbol);
  const values = snapshot.positions.map((position) => ({ symbol: position.symbol, value: position.marketValue ?? Number.NaN }));
  const [shocks, setShocks] = useState<Record<string, number | null>>({});
  const [affected, setAffected] = useState<string[]>([]);
  const [preset, setPreset] = useState<ScenarioPreset>('custom');
  const current = snapshot.valuation.complete ? scenarioValue(values, Object.fromEntries(symbols.map((symbol) => [symbol, shocks[symbol] ?? Number.NaN]))) : null;
  const stressInsights = current ? buildXRayInsights({ positions: [], averagePairwiseCorrelation: null, currentDrawdown: null, maxDrawdown: null, commonObservations: 20, requiredObservations: 20, stressScenario: { name: preset, impactPct: current.percentage, assetImpacts: current.assetImpacts.map((item) => ({ symbol: item.symbol, impactPct: item.portfolioImpactPct! })) } }).filter((item) => item.id.startsWith('stress-concentration-')) : [];
  const applyPreset = (value: ScenarioPreset) => {
    setPreset(value);
    if (value === 'custom') { setShocks({}); return; }
    const mapped = scenarioPreset(symbols, value, affected);
    setShocks(mapped);
  };
  const updateAffected = (symbol: string, checked: boolean) => setAffected((previous) => {
    const next = checked ? [...previous, symbol] : previous.filter((item) => item !== symbol);
    if (preset === 'tech' || preset === 'volatility' || preset === 'customEqual') setShocks(scenarioPreset(symbols, preset, next));
    return next;
  });
  const setEqualShock = (symbol: string, shock: number) => setShocks((previous) => ({ ...previous, [symbol]: shock }));
  const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? 'Недостаточно данных' : formatCurrency(value, snapshot.portfolio.base_currency);
  return <div className="lab-grid stress-layout">
    <section className="card">
      <div className="section-heading"><div><h2>Стресс-тест</h2><p className="caption">Детерминированное изменение текущей рыночной стоимости по заданным пользователем шокам.</p></div><span className="tag">Модельный расчёт</span></div>
      {!snapshot.valuation.complete && <p className="notice">Нужны актуальные цены всех открытых позиций.</p>}
      {!symbols.length && <p className="empty">Пустой портфель — нечего переоценивать.</p>}
      <label className="field-label" htmlFor="stress-preset">Шаблон сценария</label>
      <select id="stress-preset" className="input" value={preset} onChange={(event) => applyPreset(event.target.value as ScenarioPreset)}>
        <option value="custom">Свои изменения цен по активам</option><option value="broad">Весь рынок −10%</option><option value="broad20">Весь рынок −20%</option><option value="tech">Выбранные бумаги −25% / −8%</option><option value="volatility">Выбранные бумаги −35% / −12%</option><option value="customEqual">Единое изменение цен</option>
      </select>
      {(preset === 'tech' || preset === 'volatility' || preset === 'customEqual') && <div className="stress-selection"><p className="caption">Отметьте бумаги, к которым нужно применить выбранный сценарий.</p>{symbols.map((symbol) => <label key={symbol}><input type="checkbox" checked={affected.includes(symbol)} onChange={(event) => updateAffected(symbol, event.target.checked)} /> {symbol}</label>)}</div>}
      {symbols.map((symbol) => {
        const value = shocks[symbol]; const weight = snapshot.portfolioValue > 0 && snapshot.positions.find((position) => position.symbol === symbol)?.marketValue != null ? snapshot.positions.find((position) => position.symbol === symbol)!.marketValue! / snapshot.portfolioValue : null;
        return <div className="shock-row" key={symbol}><div className="shock-symbol"><b>{symbol}</b><small>{weight == null || !Number.isFinite(weight) ? 'Вес недоступен' : pct(weight)}</small></div><label><span className="sr-only">Изменение цены {symbol}, %</span><input aria-label={`Изменение цены ${symbol}, %`} className="input" type="number" min="-100" max="500" step="0.1" value={value == null || !Number.isFinite(value) ? '' : (value * 100).toFixed(1)} onChange={(event) => setEqualShock(symbol, event.target.value.trim() === '' ? Number.NaN : Number(event.target.value) / 100)} /></label><span>%</span><small>{current?.assetImpacts.find((item) => item.symbol === symbol) ? money(current.assetImpacts.find((item) => item.symbol === symbol)!.impactValue) : 'Недостаточно данных'}</small></div>;
      })}
      {preset === 'customEqual' && <label className="field-label">Изменение цены всех позиций, % <input className="input" type="number" min="-100" max="500" step="1" onChange={(event) => { const next = event.target.value.trim() === '' ? Number.NaN : Number(event.target.value) / 100; setShocks(Object.fromEntries(symbols.map((symbol) => [symbol, next]))); }} /></label>}
      <div className="stress-result"><div><span>Изменение портфеля</span><b>{current ? pct(current.percentage) : 'Недостаточно данных'}</b></div><div><span>Изменение стоимости</span><b>{current ? money(current.impact) : 'Недостаточно данных'}</b></div><div><span>Стоимость по сценарию</span><b>{current ? money(current.after) : 'Недостаточно данных'}</b></div></div>
      {stressInsights.map((item) => <p className="caption" key={item.id}>{item.title}: {item.message}</p>)}
      {current && <div className="table-scroll"><table><thead><tr><th>Актив</th><th>Текущий вес</th><th>Изменение цены</th><th>Вклад в изменение</th><th>Изменение в USD</th></tr></thead><tbody>{current.assetImpacts.map((item) => <tr key={item.symbol}><th scope="row">{item.symbol}</th><td>{pct(item.weight)}</td><td>{pct(item.shockPct)}</td><td>{pct(item.portfolioImpactPct)}</td><td>{money(item.impactValue)}</td></tr>)}</tbody></table></div>}
      <Formula name="Линейная стресс-модель" formula="ΔV = Σᵢ(Vᵢ × shockᵢ); impact% = Σᵢ(wᵢ × shockᵢ)">Модель переоценивает текущие позиции при заданных изменениях цен.</Formula>
    </section>
    <section className="card stress-disclaimer"><h2>Что означает этот результат</h2><p>Стресс-тест показывает результат заданных изменений цен. Это не прогноз вероятности события. Модель не учитывает ликвидность, изменение корреляций и весов, налоги, комиссии и валютную переоценку.</p><p className="caption">В шаблонах заданы условные изменения цен.</p></section>
  </div>;
}

function HistoricalReplayPanel({ snapshot, controller }: { snapshot: PortfolioSnapshot; controller: AnalyticsController }) {
  const actual = historicalStressWindows(controller.analytics.performance.riskReturns);
  const replay = controller.analytics.historicalReplay;
  const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? 'Недостаточно данных' : formatCurrency(value, snapshot.portfolio.base_currency);
  return <div className="lab-grid replay-layout">
    <section className="card"><h2>Худшие интервалы фактического счёта</h2><p>Доходности восстановлены из операций и оценок на соответствующую дату.</p>{actual.length?<div className="table-scroll"><table><thead><tr><th>Торговых дней</th><th>Начало</th><th>Конец</th><th>Доходность</th></tr></thead><tbody>{actual.map(row=><tr key={row.window}><td>{row.window}</td><td>{row.startDate}</td><td>{row.endDate}</td><td>{pct(row.return)}</td></tr>)}</tbody></table></div>:<p>Нет непрерывной истории счёта.</p>}</section>
    <section className="card"><div className="section-heading"><div><h2>Сценарий для текущих позиций</h2><p className="caption">Текущие веса применены к общим историческим доходностям активов.</p></div><span className="tag">Модель текущего состава</span></div>
      {!snapshot.valuation.complete && <p className="notice">Для расчёта нужны текущие рыночные веса всех бумаг.</p>}
      {!replay.length && <p className="notice">Для сценария не хватает общих последовательных интервалов.</p>}
      {replay.length > 0 && <div className="table-scroll"><table><thead><tr><th>Окно</th><th>Худшая доходность</th><th>Изменение стоимости по сценарию</th><th>Начало</th><th>Конец</th><th>Наблюдения</th></tr></thead><tbody>{replay.map((item) => <tr key={item.window}><th scope="row">{item.window} interval{item.window === 1 ? '' : 's'}</th><td>{pct(item.return)}</td><td>{snapshot.valuation.complete && snapshot.portfolioValue > 0 ? money(snapshot.portfolioValue * item.return) : 'Недостаточно данных'}</td><td>{item.startDate}</td><td>{item.endDate}</td><td>{item.observations}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="card"><h2>Ограничения Исторический сценарий</h2><ul><li>Модель использует сегодняшний состав и веса позиций.</li><li>Доходности бумаг учитывают дивиденды и сплиты. Для всех активов используются одни и те же даты.</li><li>Количества бумаг на исторические даты в этом сценарии не используются.</li><li>Результат относится к сегодняшнему составу. Фактическая история счёта приведена отдельно.</li><li>При разрывах цены интервал не заполняется и не соединяется через пропуск.</li></ul><p className="caption">Исторические результаты не определяют будущую доходность.</p></section>
  </div>;
}
