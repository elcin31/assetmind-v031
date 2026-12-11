import {it,expect} from 'vitest';
import {financialPeriods,profitYields} from '../src/math/companyFacts';
it('weights signed earnings yields and discloses partial coverage',()=>{
 const result=profitYields([{value:75,earningsYield:0.1,fcfYield:null},{value:25,earningsYield:-0.1,fcfYield:0.03}]);
 expect(result.pe).toBeCloseTo(20);
 expect(result.earnings.negativeWeight).toBe(.25);
 expect(result.fcf.coverage).toBe(.25);
});
it('excludes future filings and cumulative nine-month revenue from quarters',()=>{
 const common={end:'2025-09-30',form:'10-Q',filed:'2025-11-01'};
 const facts={entityName:'Test',facts:{'us-gaap':{Revenues:{units:{USD:[
 {...common,start:'2025-07-01',val:20},{...common,start:'2025-01-01',val:65},{...common,start:'2025-07-01',filed:'2026-03-01',val:21}
 ]}}}}};
 expect(financialPeriods(facts,'quarterly','2025-12-01').map(p=>p.values.revenue)).toEqual([20]);
});
it('returns unavailable yields for zero coverage and excludes nonpositive P/E',()=>{
 const empty=profitYields([]);
 expect(empty.earnings.coverage).toBeNull();
 expect(profitYields([{value:100,earningsYield:-0.05,fcfYield:null}]).pe).toBeNull();
});
