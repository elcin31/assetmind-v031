import { definitions } from '../analytics/metricDefinitions';
import { XirrDetails } from '../components/CapitalSummary';
import { AnalyticsChart } from '../components/AnalyticsChart';
import { BenchmarkSelector } from '../components/BenchmarkSelector';
import { MarketCalendar } from '../components/MarketCalendar';
import { SectorTable } from '../components/SectorTable';
import { useState, type ReactNode } from "react";
import type { PortfolioSnapshot } from "../types";
import type { AnalyticsController } from "../analytics/usePortfolioAnalytics";
import {
  isFiniteValue,
  overviewInsights,
  overviewReadouts,
  topPnlRows,
} from "../analytics/overview";
import { PortfolioHistoryChart } from "../components/PortfolioHistoryChart";
import { RiskHorizonSelector } from "../components/RiskHorizonSelector";
import { AllocationCard } from "../components/AllocationCard";
import { formatCurrency } from "../utils/format";
import { numeric, pct } from "../utils/analyticsFormat";
import "./OverviewPage.css";

const warningPriority = { LOW: 'Низкий', MEDIUM: 'Средний', HIGH: 'Высокий' } as const;

interface Props {
  snapshot: PortfolioSnapshot;
  controller: AnalyticsController;
  onHoldings: () => void;
  onTrade: () => void;
  onAnalytics: () => void;
  growthEntry?: ReactNode;
}

function Metric({
  label,
  value,
  note,
  explanation,
  loading,
  reason,
}: {
  label: string;
  value: string;
  note: string;
  explanation: string;
  loading: boolean;
  reason?: string | null;
}) {
  return (
    <div className="overview-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
      <details>
        <summary>Подробнее</summary>
        <p>{explanation}</p>
        {loading ? <p>Загрузка истории…</p> : value === "—" && reason && <p>{reason}</p>}
      </details>
    </div>
  );
}

export function OverviewPage({
  snapshot: s,
  controller: c,
  onHoldings,
  onTrade,
  onAnalytics,
  growthEntry,
}: Props) {
  const a = c.analytics;
  const [detractors, setDetractors] = useState(false);
  const readouts = overviewReadouts(s, a);
  const signals = overviewInsights(s, a, c.loading, c.errors);
  const rows = topPnlRows(a, detractors);
  const money = (value: number | null | undefined) =>
    isFiniteValue(value)
      ? formatCurrency(value, s.portfolio.base_currency)
      : "—";
  const signedMoney = (value: number | null | undefined) =>
    `${isFiniteValue(value) && value > 0 ? "+" : ""}${money(value)}`;
  const tone = (value: number | null | undefined) =>
    !isFiniteValue(value) || value === 0
      ? ""
      : value > 0
        ? "positive"
        : "negative";
  const empty =
    !s.positions.length && !s.transactions.length && !s.cashEvents?.length;
  const historyReason =
    a.history.reason ??
    a.performance.reason ??
    "Недостаточно наблюдений для выбранного периода.";
  const allocation = [...s.allocation].sort((x, y) => y.weight - x.weight);
  const lastValuation = a.history.points.at(-1);
  const priorValuation = a.history.points.at(-2);
  const dailyProfit = lastValuation && priorValuation && lastValuation.externalFlow!==null && !a.history.missingDates.some(d=>d>priorValuation.date && d<=lastValuation.date)
    ? lastValuation.value-priorValuation.value-lastValuation.externalFlow : null;
  const ledger = s.cashLedger;
  const netCapital = ledger?.complete ? ledger.deposits - ledger.withdrawals : null;
  const accountProfit = netCapital !== null && s.accountValue != null ? s.accountValue - netCapital : null;
  const compactAllocation =
    allocation.length <= 4
      ? allocation
      : [
          ...allocation.slice(0, 3),
          {
            symbol: "Остальные",
            weight: allocation.slice(3).reduce((sum, p) => sum + p.weight, 0),
            marketValue: allocation
              .slice(3)
              .reduce((sum, p) => sum + p.marketValue, 0),
          },
        ];

  return (
    <div className="overview-page" aria-label="Обзор портфеля">
      <section className="overview-hero" aria-label="Стоимость портфеля">
        <div className="overview-hero-top">
          <span className="eyebrow">ПОРТФЕЛЬ</span>
          <button className="text-button" onClick={onTrade}>
            ＋ Операция
          </button>
        </div>
        <div className="overview-value" data-testid="portfolio-value">
          {money(readouts.value)}
        </div>
        {!s.valuation.complete && (
          <p className="caption">
            Рыночная оценка неполная. Ожидаем котировки всех позиций.
          </p>
        )}
        <div className="overview-period-result">
          <div>
            <span>Дневной результат {lastValuation ? "· "+lastValuation.date : ""}</span>
            <b className={tone(dailyProfit)}>
              {c.loading ? "—" : signedMoney(dailyProfit)}
            </b>
          </div>
          <div>
            <span>TWR · {c.period}</span>
            <b className={tone(a.performance.totalReturn)}>
              {c.loading ? "—" : pct(a.performance.twr)}
            </b>
            <details>
              <summary>Как рассчитан TWR</summary>
              <p>{definitions.twr[2]}</p>
              {c.loading ? <p>Загрузка истории за выбранный период…</p> : <>
                <p>{a.sample}. Интервалов между оценками: {Math.max(0, a.points.length - 1)}.</p>
                {a.performance.twr == null && <p>{a.history.reason ?? (a.points.length < 2 ? 'Нужны оценки минимум на две даты.' : historyReason)}</p>}
              </>}
            </details>
          </div>
        </div>
        <div className="overview-hero-actions">
          <div><span>Общий результат</span><b className={tone(accountProfit)}>{signedMoney(accountProfit)}</b></div>
          <div><span>Чистые взносы</span><b>{money(netCapital)}</b></div>
          <div><span>Свободные средства</span><b>{money(ledger?.complete ? ledger.balance : null)}</b></div>
          <div><span>XIRR</span><b>{pct(s.moneyWeighted?.xirr)}</b><XirrDetails snapshot={s} /></div>
        </div>
      </section>

      {growthEntry && <div className="overview-growth-entry">{growthEntry}</div>}

      {empty && (
        <section className="card overview-empty">
          <h2>Ваш портфель начинается здесь</h2>
          <p>
            Добавьте пополнение и первую покупку, чтобы увидеть стоимость и
            результат.
          </p>
          <button className="btn btn-primary" onClick={onTrade}>
            Добавить операцию
          </button>
        </section>
      )}

      <SectorTable rows={s.valuation.complete?s.allocation.map(p=>({symbol:p.symbol,value:p.marketValue})):[]} currency={s.portfolio.base_currency} valuation title="Секторная структура"/>
      <PortfolioHistoryChart controller={c} currency={s.portfolio.base_currency} />

      <section className="card overview-performance">
        <div className="section-heading">
          <h2>Портфель и рынок</h2>
          <BenchmarkSelector value={c.benchmark} onChange={c.setBenchmark} />
        </div>
        <p>Доходность с начала выбранного периода. Начальное значение обоих индексов — 100.</p>
        <AnalyticsChart label="Портфель и рынок" secondaryLabel={c.benchmark}
          points={readouts.comparison.map(p => ({ date: p.date, value: p.portfolio, secondary: p.benchmark }))}
          format={numeric} loading={c.loading}
          reason={a.history.reason ?? a.performance.reason ?? "Для сравнения нужна непрерывная история портфеля и бенчмарка за один период."} />
        <p>Разница доходностей за период <b>{pct(readouts.excessReturn)}</b></p>
      </section>
      <section
        className="card overview-key-metrics"
        aria-label="Ключевые показатели"
      >
        <div className="section-heading">
          <h2>Ключевые показатели</h2>
          <RiskHorizonSelector controller={c} />
        </div>
        <div className="overview-metrics">
          <Metric
            label="CAGR"
            explanation={definitions.cagr[2]}
            loading={c.loading}
            value={c.loading ? "—" : pct(a.performance.cagr)}
            note={`За период ${c.period}`}
            reason={
              a.performance.reason ?? "CAGR требует минимум 30 дней истории."
            }
          />
          <Metric
            label="Шарп · текущий состав"
            explanation={definitions.sharpe[2]}
            loading={c.loading}
            value={c.loading ? "—" : numeric(a.proxy.sharpe)}
            note={`Окно ${c.riskHorizon} · использовано интервалов: ${a.proxy.riskWindow.returns.length}`}
            reason={a.proxy.riskWindow.reason ?? "Для коэффициента Шарпа нужны история доходностей модели и ненулевая волатильность."}
          />
          <Metric
            label="Максимальная просадка счёта"
            explanation={definitions.maxDrawdown[2]}
            loading={c.loading}
            value={c.loading ? "—" : pct(a.drawdown?.max)}
            note={`За период ${c.period}`}
            reason={historyReason}
          />
          <Metric
            label="Волатильность · текущий состав"
            explanation={definitions.volatility[2]}
            loading={c.loading}
            value={c.loading ? "—" : pct(a.proxy.volatility)}
            note={`Годовая · ${c.riskHorizon} proxy`}
            reason={a.proxy.riskWindow.reason ?? "Для оценки волатильности текущего состава нужны общие доходности бумаг."}
          />
        </div>
      </section>

      <section
        className="card overview-attention"
        aria-label="Требует внимания"
      >
        <div className="section-heading">
          <h2>Требует внимания</h2>
          <button className="text-button" onClick={onAnalytics}>
            Аналитика ↗
          </button>
        </div>
        {signals.length ? (
          <ul className="overview-insights">
            {signals.map((signal) => (
              <li key={signal.id} data-severity={signal.severity}>
                <span className="overview-severity">Приоритет: {warningPriority[signal.severity]}</span>
                <div>
                  <h3>{signal.title}</h3>
                  <p>{signal.explanation}</p>
                </div>
                <b>{signal.metric}</b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="caption">
            {c.loading
              ? "Проверяем доступные данные…"
              : empty
                ? "Сигналы появятся, когда в портфеле будут данные."
                : "Подтверждённых сигналов по доступным данным нет."}
          </p>
        )}
      </section>

      <div className="overview-secondary">
        <section
          className="card overview-contributors"
          aria-label="Вклад активов"
        >
          <h2>Вклад в результат</h2>
          <p className="caption">Три крупнейших вклада за всё время</p>
          <div className="chart-periods" role="group" aria-label="Тип вклада">
            <button
              aria-pressed={!detractors}
              onClick={() => setDetractors(false)}
            >
              Источники прибыли
            </button>
            <button
              aria-pressed={detractors}
              onClick={() => setDetractors(true)}
            >
              Источники убытка
            </button>
          </div>
          {rows.length ? (
            rows.map((p) => (
              <div className="overview-contributor" key={p.symbol}>
                <b>{p.symbol}</b>
                <span className={tone(p.totalPnL)}>
                  {signedMoney(p.totalPnL)}
                </span>
              </div>
            ))
          ) : (
            <p className="caption">
              Нет подтверждённых{" "}
              {detractors ? "отрицательных" : "положительных"} вкладов.
            </p>
          )}
          {!s.valuation.complete && (
            <p className="caption">Позиции без полной оценки не включены.</p>
          )}
        </section>
        {s.valuation.complete ? (
          <AllocationCard allocation={compactAllocation} />
        ) : (
          <section className="card">
            <h2>Распределение</h2>
            <p className="caption">
              Для весов нужны котировки всех открытых позиций.
            </p>
          </section>
        )}
      </div>

      <section className="card overview-holdings" aria-label="Открытые позиции">
        <div className="section-heading">
          <h2>Открытые позиции</h2>
          <button className="text-button" onClick={onHoldings}>
            Все активы →
          </button>
        </div>
        {!s.positions.length ? (
          <p className="caption">Открытых позиций пока нет.</p>
        ) : (
          <ul>
            {s.positions.slice(0, 5).map((p) => (
              <li key={p.symbol} className="overview-holding">
                <div className="overview-holding-symbol">
                  <b>{p.symbol}</b>
                </div>
                <dl>
                  <div>
                    <dt>Стоимость</dt>
                    <dd>{money(p.marketValue)}</dd>
                  </div>
                  <div>
                    <dt>Вес активов</dt>
                    <dd>
                      {pct(
                        s.valuation.complete
                          ? a.details[p.symbol]?.weight
                          : null,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Результат за всё время</dt>
                    <dd className={tone(p.totalPnL)}>
                      {signedMoney(p.totalPnL)}
                    </dd>
                  </div>
                  <div>
                    <dt>Доходность</dt>
                    <dd className={tone(a.details[p.symbol]?.positionReturn)}>
                      {pct(a.details[p.symbol]?.positionReturn)}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
      {s.positions.length > 0 && <MarketCalendar symbols={s.positions.map(p => p.symbol)} initialKind="earnings" />}
    </div>
  );
}
