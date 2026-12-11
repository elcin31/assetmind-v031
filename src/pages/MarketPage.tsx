import { useEffect, useState } from "react";
import { marketSeries } from "../data/marketSeries";
import { AnalyticsChart } from "../components/AnalyticsChart";
const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
export function MarketPage() {
  const [id, setId] = useState<string>("SP500");
  const [series, setSeries] = useState<{
    id: string;
    points: { date: string; value: number }[];
    updatedAt: string;
    archived?: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/macro?id=" + id, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (!ctrl.signal.aborted) setSeries(data);
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message);
      });
    return () => ctrl.abort();
  }, [id, retry]);
  const active = series?.id === id ? series : null;
  const last = active?.points.at(-1);
  const [, label, unit] = marketSeries.find(([key]) => key === id)!;
  return (
    <section className="card research-page">
      <header>
        <h2>Индексы и экономика США</h2>
        <label>
          Ряд FRED{" "}
          <select
            className="input"
            value={id}
            onChange={(e) => {
              setSeries(null);
              setError("");
              setId(e.target.value);
            }}
          >
            {marketSeries.map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </header>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button
            className="btn btn-ghost"
            onClick={() => {
              setError("");
              setRetry((r) => r + 1);
            }}
          >
            Повторить
          </button>
        </p>
      ) : !last ? (
        <p role="status">Загрузка ряда…</p>
      ) : (
        <>
          <h3>{label}</h3>
          <div className="series-value">
            {number.format(last.value)} <small>{unit}</small>
          </div>
          <p>Период наблюдения {last.date}</p>
          <AnalyticsChart
            label={label}
            points={active!.points}
            format={(n) => (n == null ? "—" : number.format(n))}
          />
          <p className="caption">
            {active!.archived ? "Датированный архив FRED. Загружено" : "Ответ FRED обработан"} {new Date(active!.updatedAt).toLocaleString("ru-RU")}.
            Дата публикации отсутствует в CSV источника.
          </p>
        </>
      )}
      <a href={"https://fred.stlouisfed.org/series/" + id}>
        Источник FRED · {id}
      </a>
    </section>
  );
}
