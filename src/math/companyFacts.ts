type Fact = { start?:string; end:string; val:number; filed:string; form:string };
type Concept = { units:Record<string,Fact[]> };
export type CompanyFacts = {entityName:string; facts:Record<string,Record<string,Concept>>};
const fields = {
  revenue:['RevenueFromContractWithCustomerExcludingAssessedTax','SalesRevenueNet','Revenues'],
  gross:['GrossProfit'], operating:['OperatingIncomeLoss'], earnings:['NetIncomeLoss'],
  eps:['EarningsPerShareDiluted'], interest:['InterestExpenseNonOperating','InterestExpense'],
  assets:['Assets'], equity:['StockholdersEquity'], liabilities:['Liabilities'],
  cash:['CashAndCashEquivalentsAtCarryingValue'], debtCurrent:['LongTermDebtCurrent'],
  debtLong:['LongTermDebtNoncurrent'], cfo:['NetCashProvidedByUsedInOperatingActivities'],
  capex:['PaymentsToAcquirePropertyPlantAndEquipment'], dividends:['PaymentsOfDividendsCommonStock','PaymentsOfDividends'],
  buybacks:['PaymentsForRepurchaseOfCommonStock'], sbc:['ShareBasedCompensation'],
  dilutedShares:['WeightedAverageNumberOfDilutedSharesOutstanding'],
} as const;
export type Field = keyof typeof fields;
export const companyLabels:Record<Field,string> = {
  revenue:'Выручка',gross:'Валовая прибыль',operating:'Операционная прибыль',earnings:'Чистая прибыль',eps:'Разводнённая EPS, USD',
  interest:'Процентные расходы',assets:'Активы',equity:'Собственный капитал',liabilities:'Обязательства',cash:'Денежные средства',
  debtCurrent:'Текущая часть долгосрочного долга',debtLong:'Долгосрочный долг',cfo:'Операционный денежный поток',
  capex:'Капитальные затраты',dividends:'Дивиденды',buybacks:'Выкуп акций',sbc:'Вознаграждения акциями',dilutedShares:'Среднее разводнённое число акций',
};
const instant = new Set<Field>(['assets','equity','liabilities','cash','debtCurrent','debtLong']);
export interface ReportPeriod {end:string; start:string; filed:string; values:Partial<Record<Field,number>>}
export function financialPeriods(facts:CompanyFacts, frequency:'annual'|'quarterly', asOf:string):ReportPeriod[] {
  const taxonomy = facts.facts['us-gaap'] ?? {};
  const buckets = new Map<string,ReportPeriod>();
  const entries = (Object.keys(fields) as Field[]).flatMap(field => {
    const unit = field === 'eps' ? 'USD/shares' : field === 'dilutedShares' ? 'shares' : 'USD';
    return fields[field].flatMap((tag,priority) => (taxonomy[tag]?.units[unit] ?? []).filter(f=>
      ['10-K','10-Q','10-K/A','10-Q/A'].includes(f.form) && f.filed<=asOf && f.end<=asOf && Number.isFinite(f.val)
    ).map(f=>({field,f,priority})));
  }).sort((a,b)=>a.f.filed.localeCompare(b.f.filed) || b.priority-a.priority);
  for (const {field,f} of entries) {
    if (!f.start || instant.has(field)) continue;
    const days=(Date.parse(f.end)-Date.parse(f.start))/86400000+1;
    if (frequency==='annual' ? !(days>=350 && days<=380) : !(days>=77 && days<=100)) continue;
    const key=f.start+'/'+f.end;
    const period=buckets.get(key) ?? {start:f.start,end:f.end,filed:f.filed,values:{}};
    period.values[field]=f.val;
    period.filed=f.filed;
    buckets.set(key,period);
  }
  const periods=[...buckets.values()].sort((a,b)=>b.end.localeCompare(a.end)).slice(0,8);
  for (const {field,f} of entries) {
    if (f.start || !instant.has(field)) continue;
    for (const p of periods) if (p.end===f.end) {p.values[field]=f.val; if(f.filed>p.filed)p.filed=f.filed;}
  }
  return periods;
}

export function profitYields(rows:{value:number; earningsYield:number|null; fcfYield:number|null}[]) {
  const total=rows.reduce((s,r)=>s+r.value,0);
  function aggregate(key:'earningsYield'|'fcfYield') {
    const valid=rows.filter(r=>r[key]!=null && Number.isFinite(r[key]) && r.value>0);
    const covered=valid.reduce((s,r)=>s+r.value,0);
    const value=covered>0 ? valid.reduce((s,r)=>s+r.value*r[key]!,0)/covered : null;
    return {value,coverage:total>0 ? covered/total : null,negativeWeight:covered>0 ? valid.filter(r=>r[key]!<0).reduce((s,r)=>s+r.value,0)/covered : null};
  }
  const earnings=aggregate('earningsYield');
  return {earnings,fcf:aggregate('fcfYield'),pe:earnings.value!==null && earnings.value>0 ? 1/earnings.value : null};
}
