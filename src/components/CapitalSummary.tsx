import type { PortfolioSnapshot } from '../types';
import { formatCurrency } from '../utils/format';
import { pct } from '../utils/analyticsFormat';
import { definitions } from '../analytics/metricDefinitions';
import './core-p1.css';

export function XirrDetails({ snapshot }: { snapshot: PortfolioSnapshot }) {
  const result = snapshot.moneyWeighted;
  return <details>
    <summary>Как рассчитан XIRR</summary>
    <p>{definitions.xirr[2]}</p>
    <code>{definitions.xirr[1]}</code>
    <p>Период — вся история до текущей оценки. Учтённых пополнений и выводов: {result?.cashFlowCount ?? 'неизвестно'}.</p>
    {result?.xirr == null && <p>{result?.reason ?? 'Для оценки нужны журнал денежных операций и полная стоимость счёта.'}</p>}
  </details>;
}

export function CapitalSummary({ snapshot }: { snapshot: PortfolioSnapshot }) {
  const ledger = snapshot.cashLedger;
  const mwr = snapshot.moneyWeighted;
  const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? '—' : formatCurrency(value, snapshot.portfolio.base_currency);
  const externalNet = ledger?.complete ? ledger.deposits - ledger.withdrawals : null;

  return (
    <section className="card capital-summary-card">
      <div className="section-heading">
        <div><h2>Капитал и доходность инвестора</h2><p className="caption">Денежный остаток, чистые взносы и доходность с учётом дат пополнений и выводов.</p></div>
        <span className="tag">{ledger?.complete ? 'Денежный остаток сверен' : 'Требуется полная история денежных операций'}</span>
      </div>
      <div className="capital-metrics">
        <div><span>Стоимость счёта</span><b>{money(snapshot.accountValue)}</b></div>
        <div><span>Денежный остаток</span><b>{ledger?.complete ? money(ledger.balance) : '—'}</b></div>
        <div><span>Чистые взносы</span><b>{money(externalNet)}</b></div>
        <div><span>XIRR / MWR</span><b>{pct(mwr?.xirr)}</b><XirrDetails snapshot={snapshot} /></div>
      </div>
      {ledger?.reason && <p className="notice">{ledger.reason}</p>}
    </section>
  );
}
