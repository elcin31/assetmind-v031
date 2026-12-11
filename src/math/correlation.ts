import type { HistoryBar } from "../types";
import type { CorrelationMatrix } from "../types/analytics";
import { datedReturns } from "./performance";
import { covariance, EPSILON, MIN_OBSERVATIONS, safeRatio } from "./statistics";
export function correlation(a: number[], b: number[], minimum = MIN_OBSERVATIONS): number | null {
  const cov = covariance(a, b, minimum);
  const va = covariance(a, a, minimum);
  const vb = covariance(b, b, minimum);
  const value = safeRatio(
    cov,
    va === null || vb === null || va <= EPSILON || vb <= EPSILON
      ? null
      : Math.sqrt(va) * Math.sqrt(vb),
  );
  return value === null ? null : Math.max(-1, Math.min(1, value));
}
/** Align return intervals by BOTH endpoints before covariance, never bridge a missing price. */
export function correlationMatrix(
  symbols: string[],
  histories: Map<string, HistoryBar[]>,
): CorrelationMatrix | null {
  if (!symbols.length || new Set(symbols).size !== symbols.length) return null;
  const series = symbols.map((s) => datedReturns(histories.get(s) ?? []));
  const maps = series.map(
    (rs) => new Map(rs.map((r) => [`${r.startDate}/${r.date}`, r])),
  );
  const keys = [...maps[0].keys()].filter((k) => maps.every((m) => m.has(k)));
  if (keys.length < MIN_OBSERVATIONS) return null;
  const returns = maps.map((m) => keys.map((k) => m.get(k)!));
  const values = returns.map((rs) => rs.map((r) => r.value));
  const cov = values.map((a) => values.map((b) => covariance(a, b)));
  const corr = values.map((a) => values.map((b) => correlation(a, b)));
  if (
    cov.some((row) => row.some((v) => v === null || !Number.isFinite(v * 252))) ||
    corr.some((row) => row.some((v) => v === null))
  )
    return null;
  return {
    symbols,
    returns,
    covariance: (cov as number[][]).map((row) => row.map((v) => v * 252)),
    correlation: corr as number[][],
    observations: keys.length,
  };
}
export function averageCorrelation(matrix: number[][]): number | null {
  if (
    matrix.length < 2 ||
    matrix.some(
      (row) =>
        row.length !== matrix.length ||
        row.some((v) => !Number.isFinite(v) || Math.abs(v) > 1),
    )
  )
    return null;
  const pairs = matrix.flatMap((row, i) => row.slice(i + 1));
  return pairs.reduce((a, b) => a + b / pairs.length, 0);
}

export function weightedCorrelation(matrix:number[][], weights:number[]):number|null {
  if(matrix.length!==weights.length || matrix.some(row=>row.length!==weights.length) || weights.some(w=>!Number.isFinite(w)||w<0))return null;
  let numerator=0,denominator=0;
  for(let i=0;i<weights.length;i++)for(let j=i+1;j<weights.length;j++){
    const pair=weights[i]*weights[j];
    if(!Number.isFinite(matrix[i][j]) || Math.abs(matrix[i][j])>1+1e-10)return null;
    numerator+=pair*matrix[i][j];denominator+=pair;
  }
  return denominator>0?numerator/denominator:null;
}
