import { useEffect, useState } from "react";
export function MarketCalendar({ symbols, initialKind = "fomc" }: { symbols: string[]; initialKind?: "fomc" | "earnings" }) {
  const [kind, setKind] = useState<string>(initialKind);
  const [symbol, setSymbol] = useState(symbols[0] ?? "");
  const [result, setResult] = useState<{
    key: string;
    events: { date: string; label: string }[];
    error?: string;
    updatedAt?: string;
  } | null>(null);
  const key = new URLSearchParams({ kind, symbol }).toString();
  useEffect(() => {
    if (kind !== "fomc" && !symbol) return;
    const ctrl = new AbortController();
    fetch("/api/events?" + key, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (!ctrl.signal.aborted) setResult({ key, ...data });
      })
      .catch((e) => {
        if (!ctrl.signal.aborted)
          setResult({ key, events: [], error: e.message });
      });
    return () => ctrl.abort();
  }, [key, kind, symbol]);
  const active = result?.key === key ? result : null;
  return (
    <section className="card research-page">
      <h2>Календарь на 90 дней</h2>
      <label>
        Событие{" "}
        <select
          className="input"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="fomc">Заседания FOMC</option>
          <option value="earnings">Отчётность портфеля</option>
          <option value="dividend">Дивиденды портфеля</option>
        </select>
      </label>
      {kind !== "fomc" && (
        <label>
          Компания{" "}
          <select
            value={symbol}
            className="input"
            onChange={(e) => setSymbol(e.target.value)}
          >
            {symbols.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      )}
      {kind !== "fomc" && !symbol ? (
        <p>Для календаря эмитента добавьте позицию.</p>
      ) : !active ? (
        <p role="status">Загрузка календаря…</p>
      ) : active.error ? (
        <p role="alert">{active.error}</p>
      ) : (
        <>
          {active.events.length ? (
            <ul>
              {active.events.map((e) => (
                <li key={e.date + e.label}>
                  <time>{e.date}</time> · {e.label}
                </li>
              ))}
            </ul>
          ) : (
            <p>В ответе источника отсутствуют события на выбранный период.</p>
          )}
          <p className="caption">
            Источник {kind === "fomc" ? "Federal Reserve" : "Finnhub"}.
            Запрошено {new Date(active.updatedAt!).toLocaleString("ru-RU")}.
          </p>
        </>
      )}
    </section>
  );
}
