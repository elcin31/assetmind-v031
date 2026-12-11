import type { CashLedgerSummary } from "../types";
import { formatCurrency } from "../utils/format";

export function ResultBridge({
  realized,
  unrealized,
  ledger,
  currency,
}: {
  realized: number | null;
  unrealized: number | null;
  ledger?: CashLedgerSummary;
  currency: string;
}) {
  if (!ledger?.complete || realized === null || unrealized === null)
    return (
      <p>
        Для разбора результата нужны сверенный денежный остаток и котировки всех
        позиций.
      </p>
    );
  let running = 0;
  const rows = [
    { label: "Закрытые сделки", change: realized },
    { label: "Открытые позиции", change: unrealized },
    { label: "Дивиденды", change: ledger.dividends },
    { label: "Комиссии", change: -ledger.fees },
    ...(ledger.taxes ? [{ label: "Налоги", change: -ledger.taxes }] : []),
  ].map((item) => {
    const start = running;
    running += item.change;
    return { ...item, start, end: running };
  });
  rows.push({ label: "Итого", start: 0, end: running, change: running });
  const low = Math.min(0, ...rows.map((row) => row.end));
  const high = Math.max(0, ...rows.map((row) => row.end));
  const span = high - low || 1;
  return (
    <figure className="result-bridge">
      <figcaption>Состав финансового результата</figcaption>
      {rows.map((row) => (
        <div key={row.label}>
          <span>{row.label}</span>
          <div className="bridge-track">
            <i
              style={{
                left: ((Math.min(row.start, row.end) - low) / span) * 100 + "%",
                width: (Math.abs(row.change) / span) * 100 + "%",
                background:
                  row.change < 0 ? "var(--negative)" : "var(--positive)",
              }}
            />
          </div>
          <b>{formatCurrency(row.change, currency)}</b>
        </div>
      ))}
    </figure>
  );
}
