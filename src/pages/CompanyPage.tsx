import { useState, useEffect } from "react";
import {
  companyLabels,
  ratioLabels,
  type annualRatios,
  type Field,
  type ReportPeriod,
} from "../math/companyFacts";
export interface Filing {
  ttm: ReportPeriod | null;
  archived: boolean;
  industry: string;
  ratios: ReturnType<typeof annualRatios> | null;
  name: string;
  symbol: string;
  source: string;
  updatedAt: string;
  annual: ReportPeriod[];
  quarterly: ReportPeriod[];
}
const fmt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
export function CompanyPage({ initialSymbol }: { initialSymbol: string }) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [request, setRequest] = useState({ symbol: initialSymbol });
  const [report, setReport] = useState<Filing | null>(null);
  const [error, setError] = useState("");
  const [frequency, setFrequency] = useState<"annual" | "quarterly" | "ttm">(
    "annual",
  );
  useEffect(() => {
    if (!request.symbol) return;
    const ctrl = new AbortController();
    fetch("/api/company?symbol=" + encodeURIComponent(request.symbol), {
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (!ctrl.signal.aborted) setReport(data);
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message);
      });
    return () => ctrl.abort();
  }, [request]);
  const periods =
    frequency === "ttm"
      ? report?.ttm
        ? [report.ttm]
        : []
      : (report?.[frequency].slice(0, 5) ?? []);
  return (
    <section className="card research-page">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setReport(null);
          setError("");
          setRequest({ symbol: symbol.trim().toUpperCase() });
        }}
      >
        <label>
          Тикер эмитента{" "}
          <input
            className="input"
            value={symbol}
            required
            maxLength={10}
            placeholder="AAPL"
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
          />
        </label>
        <button className="btn btn-primary">Открыть отчётность</button>
      </form>
      {error ? (
        <p role="alert">{error}</p>
      ) : !report ? (
        <p role="status">
          {request.symbol
            ? "Загрузка отчётности SEC…"
            : "Введите тикер американской компании."}
        </p>
      ) : (
        <>
          <header>
            <span>
              {report.symbol} · SEC EDGAR ·{" "}
              {report.archived ? "Архив источника" : "Получено"}{" "}
              {new Date(report.updatedAt).toLocaleDateString("ru-RU")}
            </span>
            <h2>{report.name}</h2>
            <select
              aria-label="Период отчётности"
              className="input"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as typeof frequency)}
            >
              <option value="annual">Годовые отчёты</option>
              <option value="quarterly">Квартальные отчёты</option>
              <option value="ttm">Последние 12 месяцев</option>
            </select>
          </header>
          {!periods.length ? (
            <p>
              Для этого периода нет сопоставимой отчётности. TTM требует четыре
              последовательных квартала.
            </p>
          ) : (
            <div className="table-scroll">
              <table>
                <caption>
                  Финансовая отчётность · млн USD, кроме EPS и числа акций
                </caption>
                <thead>
                  <tr>
                    <th>Конец периода</th>
                    {periods.map((p) => (
                      <th key={p.start + p.end}>{p.end}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(companyLabels) as Field[]).map((field) => (
                    <tr key={field}>
                      <th>{companyLabels[field]}</th>
                      {periods.map((p) => (
                        <td key={p.start + p.end}>
                          {p.values[field] === undefined
                            ? "—"
                            : fmt.format(
                                p.values[field]! /
                                  (field === "eps" || field === "dilutedShares"
                                    ? 1
                                    : 1e6),
                              )}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <th>Последняя подача</th>
                    {periods.map((p) => (
                      <td key={p.start + p.end}>{p.filed}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {report.ratios && (
            <>
              <h3>Фундаментальные показатели</h3>
              <p>
                Финансовый год до {report.annual[0]?.end} · капитализация
                Finnhub, если доступна. Для ROE и ROA используются средние
                остатки начала и конца года.
              </p>
              <dl className="research-ratios">
                {(Object.keys(ratioLabels) as (keyof typeof ratioLabels)[]).map(
                  (key) => {
                    const value = report.ratios![key];
                    const multiple = [
                      "pe",
                      "pfcf",
                      "interestCoverage",
                      "debtEbitda",
                      "evEbitda",
                    ].includes(key);
                    return (
                      <div key={key}>
                        <dt>{ratioLabels[key]}</dt>
                        <dd>
                          {value === null
                            ? "—"
                            : key === "netDebt"
                              ? fmt.format(value / 1e6)
                              : fmt.format(value * (multiple ? 1 : 100)) +
                                (multiple ? "×" : "%")}
                        </dd>
                      </div>
                    );
                  },
                )}
              </dl>
            </>
          )}
          <p className="caption">
            Прочерк означает отсутствие сопоставимого тега или допустимого
            знаменателя. ROIC использует операционную прибыль после фактической
            ставки налога и средний инвестированный капитал. EBITDA оценена как
            операционная прибыль плюс амортизация. Расчёт EV требует данных о
            долге, денежных средствах, привилегированном капитале и
            неконтролирующих долях. Суммы за квартал берутся из раскрытых
            периодов длительностью 77–100 дней. Данные учитывают последующие
            пересмотры.
          </p>
          <a href={report.source}>SEC Company Facts</a>
        </>
      )}
    </section>
  );
}
