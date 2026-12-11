import { expect, it } from 'vitest';
import type { CashEvent, HistoryBar, StockSplit, Transaction } from '../src/types';
import { reconstructAccountHistory } from '../src/math/accountHistory';
import { performanceMetrics } from '../src/math/performance';

function trade(
  id: string,
  day: string,
  type: 'BUY' | 'SELL',
  quantity: number,
  price: number,
): Transaction {
  return {
    id,
    portfolio_id: 'p',
    symbol: 'AAPL',
    type,
    quantity,
    price,
    currency: 'USD',
    timestamp: `${day}T14:00:00Z`,
    created_at: `${day}T14:00:01Z`,
  };
}

function split(
  id: string,
  day: string,
  numerator: number,
  denominator: number,
): Transaction {
  return {
    id,
    portfolio_id: 'p',
    symbol: 'AAPL',
    type: 'SPLIT',
    split_numerator: numerator,
    split_denominator: denominator,
    currency: 'USD',
    timestamp: `${day}T13:30:00Z`,
    created_at: `${day}T13:30:01Z`,
  };
}

function cash(
  id: string,
  day: string,
  kind: 'DEPOSIT' | 'WITHDRAWAL' | 'DIVIDEND' | 'FEE',
  amount: number,
): CashEvent {
  return {
    id,
    portfolio_id: 'p',
    kind,
    amount,
    currency: 'USD',
    timestamp: `${day}T12:00:00Z`,
    created_at: `${day}T12:00:01Z`,
  };
}

const bars: HistoryBar[] = [
  { date: '2026-01-02', close: 100 },
  { date: '2026-01-05', close: 110 },
  { date: '2026-01-06', close: 121 },
  { date: '2026-01-07', close: 133.1 },
];
const histories = new Map([['AAPL', bars]]);

it('keeps an internal BUY inside actual account TWR instead of creating a fake break', () => {
  const history = reconstructAccountHistory(
    [
      trade('buy-1', '2026-01-02', 'BUY', 1, 100),
      trade('buy-2', '2026-01-05', 'BUY', 1, 110),
    ],
    [cash('funding', '2026-01-02', 'DEPOSIT', 300)],
    histories,
    '2026-01-07',
  );

  expect(history.reason).toBeNull();
  expect(history.points.map((point) => point.value)).toEqual([300, 310, 332, 356.2]);
  expect(history.points[1]).toMatchObject({ traded: true, externalFlow: 0 });
  expect(history.points[1].dailyReturn).toBeCloseTo(10 / 300, 12);

  const performance = performanceMetrics(history.points);
  expect(performance.reason).toBeNull();
  expect(performance.twr).toBeCloseTo(356.2 / 300 - 1, 12);
});

it('keeps internal SELL proceeds as cash and preserves the account return', () => {
  const history = reconstructAccountHistory(
    [
      trade('buy', '2026-01-02', 'BUY', 2, 100),
      trade('sell', '2026-01-05', 'SELL', 1, 110),
    ],
    [cash('funding', '2026-01-02', 'DEPOSIT', 300)],
    histories,
    '2026-01-06',
  );

  expect(history.points.map((point) => point.value)).toEqual([300, 320, 331]);
  expect(history.points[1].dailyReturn).toBeCloseTo(20 / 300, 12);
  expect(history.points[2].dailyReturn).toBeCloseTo(11 / 320, 12);
});

it('does not invent exact TWR across a deposit even when the cash amount is known', () => {
  const history = reconstructAccountHistory(
    [trade('buy', '2026-01-02', 'BUY', 1, 100)],
    [
      cash('funding', '2026-01-02', 'DEPOSIT', 200),
      cash('second-funding', '2026-01-05', 'DEPOSIT', 50),
    ],
    histories,
    '2026-01-06',
  );

  expect(history.points[1]).toMatchObject({
    externalFlow: 50,
    externalFlowOccurred: true,
    dailyReturn: null,
  });
  const performance = performanceMetrics(history.points);
  expect(performance.twr).toBeNull();
  expect(performance.reason).toContain('DEPOSIT/WITHDRAWAL');
  expect(performance.riskReturns).toHaveLength(1);
});

it('treats dividends and fees as account performance rather than external funding', () => {
  const history = reconstructAccountHistory(
    [trade('buy', '2026-01-02', 'BUY', 1, 100)],
    [
      cash('funding', '2026-01-02', 'DEPOSIT', 200),
      cash('dividend', '2026-01-05', 'DIVIDEND', 5),
      cash('fee', '2026-01-06', 'FEE', 2),
    ],
    histories,
    '2026-01-06',
  );

  expect(history.points.map((point) => point.value)).toEqual([200, 215, 224]);
  expect(history.points[1].dailyReturn).toBeCloseTo(0.075, 12);
  expect(history.points[2].dailyReturn).toBeCloseTo(9 / 215, 12);
});

it('refuses actual performance when explicit funding is incomplete', () => {
  const history = reconstructAccountHistory(
    [trade('buy', '2026-01-02', 'BUY', 1, 100)],
    [],
    histories,
    '2026-01-06',
  );

  expect(history.points).toEqual([]);
  expect(history.reason).toContain('Cash ledger');
  const performance = performanceMetrics(history.points);
  expect(performance.twr).toBeNull();
  expect(performance.totalReturn).toBeNull();
});

it('never substitutes adjusted history when raw close is unavailable', () => {
  const history = reconstructAccountHistory(
    [trade('buy', '2026-01-02', 'BUY', 1, 100)],
    [cash('funding', '2026-01-02', 'DEPOSIT', 200)],
    new Map(),
    '2026-01-06',
  );

  expect(history.points).toEqual([]);
  expect(history.missingSymbols).toEqual(['AAPL']);
  expect(history.reason).toContain('raw close');
  expect(history.reason).toContain('Adjusted close не подставляется');
});

it('applies a canonical SPLIT to factual account inventory without creating cash or P&L', () => {
  const providerSplit: StockSplit = {
    date: '2026-01-05',
    timestamp: '2026-01-05T13:30:00Z',
    numerator: 2,
    denominator: 1,
    ratio: 2,
  };
  const rawBars: HistoryBar[] = [
    { date: '2026-01-02', close: 100 },
    { date: '2026-01-05', close: 50 },
    { date: '2026-01-06', close: 51 },
  ];
  const history = reconstructAccountHistory(
    [
      trade('buy', '2026-01-02', 'BUY', 1, 100),
      split('split', '2026-01-05', 2, 1),
    ],
    [cash('funding', '2026-01-02', 'DEPOSIT', 100)],
    new Map([['AAPL', rawBars]]),
    '2026-01-06',
    {
      splits: new Map([['AAPL', [providerSplit]]]),
      coverageStarts: new Map([['AAPL', '2026-01-02']]),
    },
  );

  expect(history.reason).toBeNull();
  expect(history.points.map((point) => point.value)).toEqual([100, 100, 102]);
  expect(history.points[1]).toMatchObject({ traded: false, externalFlow: 0 });
  expect(history.points[1].dailyReturn).toBe(0);
  expect(history.points[2].dailyReturn).toBeCloseTo(0.02, 12);
});

it('blocks a held provider split when the canonical ledger has no matching SPLIT row', () => {
  const providerSplit: StockSplit = {
    date: '2026-01-05',
    timestamp: '2026-01-05T13:30:00Z',
    numerator: 2,
    denominator: 1,
    ratio: 2,
  };
  const rawBars: HistoryBar[] = [
    { date: '2026-01-02', close: 100 },
    { date: '2026-01-05', close: 50 },
    { date: '2026-01-06', close: 51 },
  ];
  const history = reconstructAccountHistory(
    [trade('buy', '2026-01-02', 'BUY', 1, 100)],
    [cash('funding', '2026-01-02', 'DEPOSIT', 100)],
    new Map([['AAPL', rawBars]]),
    '2026-01-06',
    { splits: new Map([['AAPL', [providerSplit]]]) },
  );

  expect(history.points).toEqual([]);
  expect(history.missingSymbols).toEqual(['AAPL']);
  expect(history.reason).toContain('stock split AAPL 2:1');
  expect(history.reason).toContain('нет соответствующей SPLIT-записи');
});

it('does not block a split that occurs after the position was fully closed', () => {
  const providerSplit: StockSplit = {
    date: '2026-01-06',
    timestamp: '2026-01-06T13:30:00Z',
    numerator: 2,
    denominator: 1,
    ratio: 2,
  };
  const history = reconstructAccountHistory(
    [
      trade('buy', '2026-01-02', 'BUY', 1, 100),
      trade('sell', '2026-01-05', 'SELL', 1, 110),
    ],
    [cash('funding', '2026-01-02', 'DEPOSIT', 100)],
    histories,
    '2026-01-07',
    { splits: new Map([['AAPL', [providerSplit]]]) },
  );

  expect(history.reason).toBeNull();
  expect(history.points.at(-1)?.value).toBe(110);
});

it('refuses inventory older than the first actually observed raw-price point', () => {
  const history = reconstructAccountHistory(
    [trade('buy', '2026-01-02', 'BUY', 1, 100)],
    [cash('funding', '2026-01-02', 'DEPOSIT', 200)],
    histories,
    '2026-01-07',
    { coverageStarts: new Map([['AAPL', '2026-01-03']]) },
  );

  expect(history.points).toEqual([]);
  expect(history.missingSymbols).toEqual(['AAPL']);
  expect(history.reason).toContain('старше первой фактически доступной raw-price точки');
});

it('links a deposit at a known all-cash valuation before the first purchase', () => {
  const history = reconstructAccountHistory(
    [trade('buy', '2026-01-05', 'BUY', 1, 100)],
    [cash('initial','2026-01-02','DEPOSIT',100), cash('second','2026-01-05','DEPOSIT',100)],
    histories,'2026-01-05',
  );
  expect(history.points.map(p=>p.value)).toEqual([100,210]);
  expect(performanceMetrics(history.points).twr).toBeCloseTo(0.05,12);
});

it('reconciles linked contributions after a fractional sale and a dividend',async()=>{
 const {linkAccountContributions}=await import('../src/math/attribution');
 const result=reconstructAccountHistory([trade('buy','2026-01-02','BUY',1,100),trade('sell','2026-01-05','SELL',0.5,110)],
 [cash('fund','2026-01-02','DEPOSIT',200),{...cash('div','2026-01-06','DIVIDEND',4),symbol:'AAPL'}],histories,'2026-01-06');
 expect(linkAccountContributions(result.points)?.rows[0].value).toBeCloseTo((10+5.5+4)/200,12);
});

it('includes tax withholding in performance as an internal expense',()=>{
 const tax:CashEvent={...cash('tax','2026-01-05','FEE',3),kind:'TAX'};
 const history=reconstructAccountHistory([trade('buy','2026-01-02','BUY',1,100)],[cash('fund','2026-01-02','DEPOSIT',200),tax],histories,'2026-01-05');
 expect(history.points.at(-1)?.value).toBe(207);
 expect(performanceMetrics(history.points).twr).toBeCloseTo(.035);
});

it('values a cash-only account on observed sessions with deposits and fees',()=>{
 const history=reconstructAccountHistory([], [cash('d','2026-01-02','DEPOSIT',100),cash('f','2026-01-05','FEE',1)],new Map(),'2026-01-05',{sessionDates:['2026-01-02','2026-01-05']});
 expect(history.points.map(p=>p.value)).toEqual([100,99]);
 expect(performanceMetrics(history.points).twr).toBeCloseTo(-.01);
});

it('links subperiods around a broker-marked deposit while securities are held',()=>{
 const topUp:CashEvent={...cash('add','2026-01-05','DEPOSIT',50),value_before_flow:105};
 const history=reconstructAccountHistory([trade('buy','2026-01-02','BUY',1,100)],[cash('fund','2026-01-02','DEPOSIT',100),topUp],histories,'2026-01-05');
 expect(performanceMetrics(history.points).twr).toBeCloseTo(1.05*(160/155)-1,12);
});
