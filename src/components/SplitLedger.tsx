import {useRef,useState} from 'react';
import type {Transaction,SplitTransaction} from '../types';
import {addTransaction,updateTransaction,deleteTransaction} from '../storage/portfolio';
export function SplitLedger({transactions,currency,userId,onChanged,onError}:{transactions:Transaction[];currency:string;userId:string;onChanged:()=>void;onError:(msg:string|null)=>void}){
  const [editing,setEditing]=useState('');
  const [symbol,setSymbol]=useState('');
  const [date,setDate]=useState('');
  const [numerator,setNumerator]=useState('');
  const [denominator,setDenominator]=useState('');
  const [confirm,setConfirm]=useState('');
  const [busy,setBusy]=useState(false);
  const retry=useRef<{payload:string;id:string}|null>(null);
  const rows=transactions.filter((t):t is SplitTransaction=>t.type==='SPLIT').sort((a,b)=>b.timestamp.localeCompare(a.timestamp));
  function reset(){setEditing('');setSymbol('');setDate('');setNumerator('');setDenominator('');retry.current=null;}
  async function submit(){
    const input={type:'SPLIT' as const,symbol:symbol.trim().toUpperCase(),currency,timestamp:new Date(date+'Z').toISOString(),split_numerator:Number(numerator),split_denominator:Number(denominator)};
    const payload=JSON.stringify(input);
    setBusy(true);onError(null);
    try{
      if(editing)await updateTransaction(editing,input,userId);
      else {
        if(retry.current?.payload!==payload)retry.current={payload,id:crypto.randomUUID()};
        await addTransaction(input,retry.current.id,userId);
      }
      reset();onChanged();
    }catch(error){onError(error instanceof Error?error.message:'Не удалось сохранить сплит.');}finally{setBusy(false);}
  }
  async function remove(id:string){
    setBusy(true);try{await deleteTransaction(id,userId);setConfirm('');if(editing===id)reset();onChanged();}
    catch(error){onError(error instanceof Error?error.message:'Не удалось удалить сплит.');}finally{setBusy(false);}
  }
  return <section className="card"><h2>Сплиты</h2><form className="cash-form-grid" onSubmit={e=>{e.preventDefault();void submit()}}>
  <label>Тикер сплита<input className="input" required maxLength={20} value={symbol} onChange={e=>setSymbol(e.target.value.toUpperCase())}/></label>
  <label>Дата и время, UTC<input className="input" type="datetime-local" required value={date} onChange={e=>setDate(e.target.value)}/></label>
  <label>Новых акций<input className="input" type="number" step="any" min="0.00000001" required value={numerator} onChange={e=>setNumerator(e.target.value)}/></label>
  <label>На старых акций<input className="input" type="number" step="any" min="0.00000001" required value={denominator} onChange={e=>setDenominator(e.target.value)}/></label>
  <button className="btn btn-primary" disabled={busy}>{editing?'Сохранить сплит':'Добавить сплит'}</button>{editing&&<button type="button" className="btn btn-ghost" onClick={reset}>Отмена</button>}</form>
  {rows.map(t=><div key={t.id} className="metric-row"><span>{t.timestamp.slice(0,10)} · {t.symbol} · {t.split_numerator} к {t.split_denominator}</span><button className="text-button" disabled={busy} onClick={()=>{setEditing(t.id);setSymbol(t.symbol);setDate(new Date(t.timestamp).toISOString().slice(0,16));setNumerator(String(t.split_numerator));setDenominator(String(t.split_denominator));}}>Изменить</button>
  <button className="text-button" disabled={busy} onClick={()=>confirm===t.id?void remove(t.id):setConfirm(t.id)}>{confirm===t.id?'Подтвердить удаление':'Удалить'}</button></div>)}</section>;
}
