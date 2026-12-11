import type { CashEvent, CashLedgerSummary, Transaction } from '../types';
import { tradeTransactions } from './securityLedger';

const EPS = 1e-6;
const round = (value: number) => Math.round(value * 1e8) / 1e8;
const normalizeCurrency = (value: string) => value.trim().toUpperCase();

interface LedgerOperation {
  id: string;
  timestamp: string;
  createdAt: string;
  delta: number;
  external: number;
  kind: string;
}

export interface CashLedgerEntry {
  id: string;
  timestamp: string;
  kind: string;
  delta: number;
  balance: number;
  externalFlow: number;
}

export interface CashLedgerResult extends CashLedgerSummary {
  entries: CashLedgerEntry[];
}

function unavailable(reason: string): CashLedgerResult {
  return {
    complete: false,
    balance: 0,
    minimumBalance: 0,
    reason,
    deposits: 0,
    withdrawals: 0,
    dividends: 0,
    fees: 0,
    entries: [],
  };
}

/**
 * Reconstruct the account cash balance from explicit funding/cash events and
 * trade executions. SPLIT rows are inventory-only corporate actions and are
 * deliberately excluded from cash operations.
 */
export function buildCashLedger(
  transactions: Transaction[],
  cashEvents: CashEvent[],
  asOf = new Date().toISOString(),
  expectedCurrency?: string,
): CashLedgerResult {
  const cutoff = Date.parse(asOf);
  if (!Number.isFinite(cutoff)) return unavailable('Cash ledger недоступен: некорректная дата оценки.');

  if (
    transactions.some((tx) => !Number.isFinite(Date.parse(tx.timestamp))) ||
    cashEvents.some((event) => !Number.isFinite(Date.parse(event.timestamp)))
  ) {
    return unavailable('Cash ledger недоступен: обнаружена операция с некорректной датой.');
  }

  const eligibleTransactions = transactions.filter((tx) => Date.parse(tx.timestamp) <= cutoff);
  const eligibleTrades = tradeTransactions(eligibleTransactions);
  const eligibleCashEvents = cashEvents.filter((event) => Date.parse(event.timestamp) <= cutoff);
  const invalidTransaction = eligibleTrades.some(
    (tx) =>
      !tx.id ||
      !Number.isFinite(tx.quantity) ||
      tx.quantity <= 0 ||
      !Number.isFinite(tx.price) ||
      tx.price <= 0 ||
      !Number.isFinite(Date.parse(tx.created_at)) ||
      !normalizeCurrency(tx.currency),
  );
  const invalidSplit = eligibleTransactions.some(
    (tx) => tx.type === 'SPLIT' && (
      !tx.id ||
      !Number.isFinite(tx.split_numerator) || tx.split_numerator <= 0 ||
      !Number.isFinite(tx.split_denominator) || tx.split_denominator <= 0 ||
      tx.split_numerator === tx.split_denominator ||
      !Number.isFinite(Date.parse(tx.created_at)) ||
      !normalizeCurrency(tx.currency)
    ),
  );
  const invalidCashEvent = eligibleCashEvents.some(
    (event) =>
      !event.id ||
      !['DEPOSIT', 'WITHDRAWAL', 'DIVIDEND', 'FEE', 'TAX'].includes(event.kind) ||
      !Number.isFinite(event.amount) ||
      event.amount <= 0 ||
      !Number.isFinite(Date.parse(event.created_at)) ||
      !normalizeCurrency(event.currency),
  );
  if (invalidTransaction || invalidSplit || invalidCashEvent) {
    return unavailable('Cash ledger недоступен: обнаружена некорректная операция.');
  }

  const operations: LedgerOperation[] = [];
  const normalizedExpected = expectedCurrency ? normalizeCurrency(expectedCurrency) : null;
  const currencies = new Set(
    [...eligibleTransactions.map((tx) => tx.currency), ...eligibleCashEvents.map((event) => event.currency)]
      .map(normalizeCurrency),
  );
  const currencyMismatch =
    currencies.size > 1 ||
    (normalizedExpected !== null &&
      [...currencies].some((currency) => currency !== normalizedExpected));

  if (currencyMismatch) {
    return unavailable(
      normalizedExpected
        ? `Cash ledger недоступен: операции должны быть в базовой валюте ${normalizedExpected}. FX-конвертация не подставляется автоматически.`
        : 'Cash ledger недоступен: обнаружены смешанные валюты без FX-истории.',
    );
  }

  for (const tx of eligibleTrades) {
    const notional = tx.quantity * tx.price;
    operations.push({
      id: tx.id,
      timestamp: tx.timestamp,
      createdAt: tx.created_at,
      delta: tx.type === 'BUY' ? -notional : notional,
      external: 0,
      kind: tx.type,
    });
  }

  let deposits = 0;
  let withdrawals = 0;
  let dividends = 0;
  let fees = 0;
  let taxes = 0;
  for (const event of eligibleCashEvents) {
    let delta = 0;
    let external = 0;
    if (event.kind === 'DEPOSIT') { delta = event.amount; external = event.amount; deposits += event.amount; }
    if (event.kind === 'WITHDRAWAL') { delta = -event.amount; external = -event.amount; withdrawals += event.amount; }
    if (event.kind === 'DIVIDEND') { delta = event.amount; dividends += event.amount; }
    if (event.kind === 'TAX') { delta = -event.amount; taxes += event.amount; }
    if (event.kind === 'FEE') { delta = -event.amount; fees += event.amount; }
    operations.push({
      id: event.id,
      timestamp: event.timestamp,
      createdAt: event.created_at,
      delta,
      external,
      kind: event.kind,
    });
  }

  operations.sort((a, b) => {
    const byTime = Date.parse(a.timestamp) - Date.parse(b.timestamp);
    if (byTime) return byTime;
    const byCreated = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return byCreated || a.id.localeCompare(b.id);
  });

  let balance = 0;
  let minimumBalance = 0;
  let firstDeficit: CashLedgerEntry | null = null;
  const entries: CashLedgerEntry[] = [];
  for (const operation of operations) {
    balance = round(balance + operation.delta);
    if (Math.abs(balance) < EPS) balance = 0;
    minimumBalance = Math.min(minimumBalance, balance);
    const entry: CashLedgerEntry = {
      id: operation.id,
      timestamp: operation.timestamp,
      kind: operation.kind,
      delta: round(operation.delta),
      balance,
      externalFlow: round(operation.external),
    };
    entries.push(entry);
    if (!firstDeficit && balance < -EPS) firstDeficit = entry;
  }

  const complete = firstDeficit === null;
  return {
    complete,
    balance: round(balance),
    minimumBalance: round(minimumBalance),
    reason: complete
      ? null
      : `Cash ledger неполный: после операции ${firstDeficit!.kind} от ${new Date(firstDeficit!.timestamp).toLocaleDateString('ru-RU')} баланс становится отрицательным. Добавьте недостающее пополнение до этой операции.`,
    deposits: round(deposits),
    withdrawals: round(withdrawals),
    dividends: round(dividends),
    fees: round(fees),
    taxes: round(taxes),
    entries,
  };
}
