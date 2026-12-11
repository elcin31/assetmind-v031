import { useState, useEffect } from "react";
import type { Quote } from "../types";
const funds = [
  ["IWM", "Russell 2000"],
  ["XLC", "Коммуникации"],
  ["XLY", "Товары длительного спроса"],
  ["XLP", "Товары первой необходимости"],
  ["XLE", "Энергетика"],
  ["XLF", "Финансы"],
  ["XLV", "Здравоохранение"],
  ["XLI", "Промышленность"],
  ["XLB", "Материалы"],
  ["XLRE", "Недвижимость"],
  ["XLK", "Информационные технологии"],
  ["XLU", "Коммунальные услуги"],
];
export function SectorMarket() {
  const [symbol, setSymbol] = useState("IWM");
  const [result, setResult] = useState<{
    symbol: string;
    quote?: Quote;
    error?: string;
  }>();
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/quote?symbol=" + symbol, { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Поставщик не предоставил котировку ETF.");
        const quote: Quote = await res.json();
        if (!ctrl.signal.aborted) setResult({ symbol, quote });
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setResult({ symbol, error: e.message });
      });
    return () => ctrl.abort();
  }, [symbol]);
  const active = result?.symbol === symbol ? result : null;
  return (
    <section className="card">
      <h2>Индекс малой капитализации и секторы</h2>
      <p>
        Рыночные ориентиры по котировкам ETF. IWM отслеживает Russell 2000,
        фонды Select Sector SPDR представляют 11 секторов S&amp;P 500.
      </p>
      <select
        aria-label="Рыночный ориентир"
        className="input"
        value={symbol}
        onChange={(e) => setSymbol(e.target.value)}
      >
        {funds.map(([id, label]) => (
          <option key={id} value={id}>
            {label} · {id}
          </option>
        ))}
      </select>
      {!active ? (
        <p role="status">Загрузка котировки…</p>
      ) : active.error ? (
        <p role="alert">{active.error}</p>
      ) : (
        <p>
          {active.quote?.price.toLocaleString("ru-RU")} USD ·{" "}
          {active.quote?.timestamp
            ? new Date(active.quote.timestamp * 1000).toLocaleString("ru-RU")
            : "Время котировки отсутствует"}{" "}
          · Finnhub
        </p>
      )}
    </section>
  );
}
