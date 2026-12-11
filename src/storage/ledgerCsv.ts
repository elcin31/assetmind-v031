import Papa from "papaparse";
import type { CashEvent, Portfolio, Transaction } from "../types";
import { validateAccountBackup } from "./accountBackup";

const fields = [
  "id",
  "portfolio_id",
  "timestamp",
  "created_at",
  "type",
  "symbol",
  "quantity",
  "price",
  "amount",
  "currency",
  "split_numerator",
  "split_denominator",
  "client_request_id",
  "value_before_flow",
];
export function encodeLedger(
  transactions: Transaction[],
  cashEvents: CashEvent[],
) {
  const rows = [
    ...transactions,
    ...cashEvents.map((event) => ({ ...event, type: event.kind })),
  ];
  rows.sort(
    (a, b) =>
      a.timestamp.localeCompare(b.timestamp) ||
      a.created_at.localeCompare(b.created_at),
  );
  return (
    Papa.unparse(rows, { columns: fields, escapeFormulae: true }) ||
    fields.join(",")
  );
}

export function decodeLedger(raw: string, portfolio: Portfolio) {
  const parsed = Papa.parse<Record<string, string>>(raw, {
    header: true,
    delimiter: ",",
    skipEmptyLines: "greedy",
  });
  if (
    parsed.errors.length ||
    fields
      .filter((field) => field !== "value_before_flow")
      .some((field) => !parsed.meta.fields?.includes(field))
  )
    throw new Error("Проверьте заголовок и строки CSV AssetMind.");
  const transactions = [];
  const cashEvents = [];
  for (const row of parsed.data) {
    const base = {
      id: row.id,
      portfolio_id: row.portfolio_id,
      timestamp: row.timestamp,
      created_at: row.created_at,
      currency: row.currency,
      ...(row.client_request_id && {
        client_request_id: row.client_request_id,
      }),
    };
    if (row.type === "SPLIT") {
      transactions.push({
        ...base,
        symbol: row.symbol,
        type: row.type,
        split_numerator: Number(row.split_numerator),
        split_denominator: Number(row.split_denominator),
      });
    } else if (row.type === "BUY" || row.type === "SELL") {
      transactions.push({
        ...base,
        symbol: row.symbol,
        type: row.type,
        price: Number(row.price),
        quantity: Number(row.quantity),
      });
    } else {
      cashEvents.push({
        ...base,
        kind: row.type,
        amount: Number(row.amount),
        ...(row.value_before_flow && {
          value_before_flow: Number(row.value_before_flow),
        }),
        ...(row.symbol && { symbol: row.symbol }),
      });
    }
  }
  return validateAccountBackup({
    format: "assetmind-account-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    portfolio,
    transactions,
    cashEvents,
  });
}
