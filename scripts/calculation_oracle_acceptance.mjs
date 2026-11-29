import fs from 'node:fs';import {transformWithEsbuild} from 'vite';import assert from 'node:assert/strict';
export async function runCalculationOracleAcceptance(client){
 const {code}=await transformWithEsbuild(fs.readFileSync(new URL('../src/lib/money.ts',import.meta.url),'utf8'),'money.ts',{loader:'ts',target:'es2022'});
 const {calculateLineItem,calculateDocumentTotals,toPaise}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 let seed=20261129;const random=max=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%max;};
 const rows=Array.from({length:10000},(_,id)=>({id,q:(random(100000)+1)/1000,p:random(10000000)/100,d:random(10001)/100,r:[0,5,12,18,28,40][random(6)]}));
 const {rows:expected}=await client.query(`WITH inputs AS(SELECT * FROM jsonb_to_recordset($1::jsonb) x(id int,q numeric,p numeric,d numeric,r numeric)),gross AS(SELECT *,round(q*p,2) g FROM inputs),discounts AS(SELECT *,round(g*d/100,2) disc FROM gross),tax AS(SELECT *,round((g-disc)*r/100,2) tax FROM discounts) SELECT id,g::text,disc::text,(g-disc)::text taxable,tax::text,(g-disc+tax)::text total FROM tax ORDER BY id`,[JSON.stringify(rows)]);
 for(const record of expected){const input=rows[record.id],actual=calculateLineItem(input.q,input.p,input.d,input.r);for(const [field,key] of [['grossAmount','g'],['discountAmount','disc'],['taxableAmount','taxable'],['taxAmount','tax'],['totalAmount','total']])assert.equal(toPaise(actual[field]),toPaise(Number(record[key])),'PostgreSQL oracle mismatch at line '+record.id+' '+field);}
 let documents=0;
 for(let n=0;n<1000;n++){
  const inputs=rows.slice(n*9,n*9+9).map(x=>({quantity:x.q,unitPrice:x.p,discountPercent:x.d,taxRate:x.r}));
  const initial=calculateDocumentTotals(inputs);const discount=Number((initial.taxableAmount*random(10000)/10000).toFixed(2));const result=calculateDocumentTotals(inputs,discount);
  assert.equal(toPaise(result.grossSubtotal)-toPaise(result.discountTotal)+toPaise(result.taxAmount),toPaise(result.totalAmount));assert.equal(result.items.reduce((s,x)=>s+toPaise(x.documentDiscountShare),0),toPaise(discount));assert.ok(result.items.every(x=>x.taxableAmount>=0&&x.taxAmount>=0));documents++;
 }
 return '10,000 lines compared with PostgreSQL NUMERIC (50,000 monetary fields); 1,000 document allocation cases reconciled.';
}
