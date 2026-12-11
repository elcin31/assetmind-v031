import { sectorTotals } from "../math/sectors";
import { formatCurrency } from "../utils/format";
import { pct } from "../utils/analyticsFormat";
export function SectorTable({
  rows,
  valuation,
  title,
  currency,
}: {
  rows: { symbol: string; value: number }[];
  valuation: boolean;
  title: string;
  currency: string;
}) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return (
    <section className="card">
      <h2>{title}</h2>
      {rows.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Сектор</th>
                <th>{valuation ? "Стоимость" : "Вклад в P&L"}</th>
                {valuation && <th>Доля бумаг</th>}
              </tr>
            </thead>
            <tbody>
              {sectorTotals(rows).map(([name, value]) => (
                <tr key={name}>
                  <th>{name}</th>
                  <td>{formatCurrency(value, currency)}</td>
                  {valuation && (
                    <td>{pct(total > 0 ? value / total : null)}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Для разбивки нужны операции и полная рыночная оценка.</p>
      )}
      <p className="caption">
        Группировка по последнему загруженному составу фондов Select Sector
        SPDR. Для ETF без сквозной разбивки и бумаг вне справочника указано «Без
        классификации».
      </p>
    </section>
  );
}
