import { expect, it } from 'vitest';
import { decodeLedger, encodeLedger } from '../src/storage/ledgerCsv';
import type { CashEvent, TradeTransaction } from '../src/types';
const timestamp = '2025-03-01T10:00:00Z';
const portfolio = {id:'p', name:'Portfolio', base_currency:'USD', created_at:timestamp};
const base = {portfolio_id:'p', timestamp, currency:'USD', created_at:timestamp};
it('preserves fractional executions and cash rows across CSV exchange', () => {
  const buy: TradeTransaction = {...base, type:'BUY', symbol:'VTI', quantity:0.125, price:279, id:'b'};
  const deposit: CashEvent = {...base, kind:'DEPOSIT', amount:100, id:'a'};
  const csv = encodeLedger([buy], [deposit]);
  const imported = decodeLedger(csv, portfolio);
  expect(imported.transactions).toEqual([buy]);
  expect(imported.cashEvents).toEqual([deposit]);
  expect(() => decodeLedger(csv.replace('DEPOSIT','unknown'), portfolio)).toThrow();
});
