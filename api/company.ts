import type { VercelRequest,VercelResponse } from '@vercel/node';
import { publicSeries } from '../server/publicSeries.js';
import { financialPeriods, type CompanyFacts } from '../src/math/companyFacts.js';

export default async function handler(req:VercelRequest,res:VercelResponse) {
  if(req.method!=='GET') return res.status(405).end();
  const symbol=String(req.query.symbol ?? '').trim().toUpperCase();
  if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)) return res.status(400).json({error:'Некорректный тикер'});
  try {
    const directory=JSON.parse(await publicSeries('https://www.sec.gov/files/company_tickers.json',86400000)) as Record<string,{ticker:string;cik_str:number}>;
    const issuer=Object.values(directory).find(row=>row.ticker===symbol.replace('.','-'));
    if(!issuer) return res.status(404).json({error:'Тикер отсутствует в справочнике эмитентов SEC.'});
    const cik=String(issuer.cik_str).padStart(10,'0');
    const source='https://data.sec.gov/api/xbrl/companyfacts/CIK'+cik+'.json';
    const facts:CompanyFacts=JSON.parse(await publicSeries(source,3600000));
    const updatedAt=new Date().toISOString();
    const day=updatedAt.slice(0,10);
    res.setHeader('Cache-Control','public, s-maxage=3600');
    return res.json({name:facts.entityName,symbol,source,updatedAt,annual:financialPeriods(facts,'annual',day),quarterly:financialPeriods(facts,'quarterly',day)});
  } catch(error) {return res.status(502).json({error:error instanceof Error ? error.message : 'SEC недоступна'});}
}
