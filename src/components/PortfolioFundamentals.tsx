import {useEffect,useState} from 'react';
import {profitYields} from '../math/companyFacts';
import type {Position} from '../types';
import type {Filing} from '../pages/CompanyPage';
import {pct} from '../utils/analyticsFormat';
export function PortfolioFundamentals({positions}:{positions:Position[]}) {
  const [values,setValues]=useState<Record<string,Filing|null>>({});
  const symbols=positions.map(p=>p.symbol).sort().join(',');
  useEffect(()=>{
    const controller=new AbortController();
    async function read() {
      const result:Record<string,Filing|null>={};
      for(const symbol of symbols.split(',').filter(Boolean)) {
        if(controller.signal.aborted)return;
        try {
          const response=await fetch('/api/company?symbol='+encodeURIComponent(symbol),{signal:controller.signal});
          result[symbol]=response.ok?await response.json():null;
        }catch{result[symbol]=null;}
        if(!controller.signal.aborted)setValues({...result});
      }
    }
    void read();
    return ()=>controller.abort();
  },[symbols]);
  if(!positions.length || positions.some(p=>p.marketValue===undefined))return <p>Для агрегации нужны позиции с полной рыночной оценкой.</p>;
  const rows=positions.map(p=>({value:p.marketValue!,earningsYield:values[p.symbol]?.ratios?.earningsYield??null,fcfYield:values[p.symbol]?.ratios?.fcfYield??null}));
  const result=profitYields(rows);
  return <section className="card"><h2>Фундаментальные показатели портфеля</h2><p>По последнему доступному финансовому году каждого эмитента. Веса рассчитаны по рыночной стоимости бумаг.</p>
  <div className="table-scroll"><table><thead><tr><th>Показатель</th><th>Значение</th><th>Покрытие</th><th>Доля с отрицательным результатом¹</th></tr></thead><tbody>
  {[result.earnings,result.fcf].map((metric,i)=>{return <tr key={i}><th>{i?'FCF Yield':'Earnings Yield'}</th><td>{pct(metric.value)}</td><td>{pct(metric.coverage)}</td><td>{pct(metric.negativeWeight)}</td></tr>})}
  </tbody></table></div><p>P/E покрытой части портфеля <b>{result.pe?.toFixed(2)??'—'}</b></p>
  <p className="caption">¹ Среди покрытых позиций. Отрицательная прибыль входит в сумму взвешенных доходностей. P/E равен обратной величине положительного Earnings Yield.</p>
  {positions.some(p=>!(p.symbol in values)) && <p role="status">Загрузка отчётности…</p>}</section>;
}
