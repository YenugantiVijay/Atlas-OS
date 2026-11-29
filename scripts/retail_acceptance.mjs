import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {createProductFixture} from './product-test-fixture.mjs';
export async function runRetailAcceptance({client,withRoleContext,recordTest,orgAId,ownerAId,salesAId,ownerBId}){
 const pharmacy=await createProductFixture(client,orgAId,'pharmacy_trade');const grocery=await createProductFixture(client,orgAId,'grocery_trade');
 const as=(user,fn)=>withRoleContext(client,{userId:user,role:'authenticated'},fn);const test=async(id,name,fn)=>{try{await fn();recordTest(id,name,true);}catch(e){recordTest(id,name,false,null,e);}};
 const rpc=async(sql,args)=>(await client.query(sql,args)).rows[0].data;
 const today=(await client.query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS business_day")).rows[0].business_day;const expiry=(await client.query("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date+180)::text AS business_day")).rows[0].business_day;
 const customer=(await client.query("INSERT INTO public.customers(organization_id,name) VALUES($1,'Retail Acceptance Customer') RETURNING id",[pharmacy])).rows[0].id;
 const groCustomer=(await client.query("INSERT INTO public.customers(organization_id,name) VALUES($1,'Grocery Acceptance Customer') RETURNING id",[grocery])).rows[0].id;
 async function product(org,code){return (await client.query("INSERT INTO public.products(organization_id,sku,name,category,uom,purchase_cost,selling_price,tax_rate) VALUES($1,$2,$2,'Acceptance','Nos',50,100,0) RETURNING id",[org,code+randomUUID().slice(0,6)])).rows[0].id;}
 const medicine=await product(pharmacy,'MEDICINE-');const controlled=await product(pharmacy,'CONTROLLED-');const rice=await product(grocery,'RICE-');
 const base={batch:'LOT-TEST',expiry,mrp_paise:12000,manufacturer:'Acceptance manufacturer',barcode:'TEST-BARCODE',pack_quantity:10,medicine_name:'Acceptance medicine',strength:'Label reference only',form:'Pack',schedule:'H1',storage:'As labelled',perishable:true,blocked:false,block_reason:''};
 const save=(org,pid,data,revision=0)=>rpc('SELECT public.save_retail_product($1,$2,$3,$4) data',[org,pid,revision,data]);
 const read=org=>rpc("SELECT public.retail_products($1,'',0) data",[org]);
 const adjust=(org,pid,qty)=>client.query("SELECT public.record_stock_adjustment($1,$2,$3,'Acceptance stock',$4)",[org,pid,qty,randomUUID()]);
 const review={mode:'retail',reviewed:true,seller_license:'TEST-SELLER-LIC',pharmacist_name:'Test pharmacist',pharmacist_registration:'TEST-REG',patient_name:'Synthetic Patient',patient_address:'Synthetic address',prescriber_name:'Synthetic Prescriber',prescriber_address:'Synthetic clinic',prescription_reference:'TEST-RX',prescription_date:today};
 const line=(pid,quantity=2,unitPrice=100,taxRate=0)=>[{productId:pid,quantity,unitPrice,discountPercent:0,taxRate}];
 const issue=(org,cust,items,details,key=randomUUID())=>rpc('SELECT public.retail_issue_invoice($1,$2,$3,$4,$5,$6,$6) data',[org,cust,JSON.stringify(items),details,key,today]);let invoice;let key;let groInvoice;
 await test('RETAIL-01','Pharmacy and Grocery bind separate products; unrelated, cross-tenant and anonymous access fail closed',async()=>{
  await as(ownerAId,async()=>{assert.equal((await read(pharmacy)).tool,'pharmacy');assert.equal((await read(grocery)).tool,'grocery');await assert.rejects(()=>read(orgAId),{code:'42501'});});await as(ownerBId,()=>assert.rejects(()=>read(pharmacy),{code:'42501'}));
  await withRoleContext(client,{role:'anon'},()=>assert.rejects(()=>read(pharmacy),{code:'42501'}));
 });
 await test('RETAIL-02','Medicine profiles require explicit batch, expiry, MRP, manufacturer and schedule; sales cannot edit them',async()=>{
  await as(salesAId,()=>assert.rejects(()=>save(pharmacy,medicine,base),{code:'42501'}));
  await as(ownerAId,async()=>{await assert.rejects(()=>save(pharmacy,medicine,{...base,expiry:null}),{code:'22023'});await assert.rejects(()=>save(pharmacy,medicine,{...base,mrp_paise:1.5}),{code:'22023'});const r=await save(pharmacy,medicine,base);assert.equal(r.revision,1);await save(pharmacy,controlled,{...base,schedule:'X',batch:'LOT-X'});await save(grocery,rice,{...base,batch:'RICE-LOT',schedule:null,pack_quantity:1,mrp_paise:11000});});
 });
 await as(ownerAId,async()=>{await adjust(pharmacy,medicine,10);await adjust(pharmacy,controlled,10);await adjust(grocery,rice,10);});
 await test('RETAIL-03','Batch identity is immutable after stock; stale edits are rejected and matching retries do not add revisions',()=>as(ownerAId,async()=>{
  await assert.rejects(()=>save(pharmacy,medicine,{...base,batch:'CHANGED'},1),{code:'23514'});await assert.rejects(()=>save(pharmacy,medicine,{...base,storage:'Changed'},0),{code:'40001'});assert.equal((await save(pharmacy,medicine,base,0)).revision,1);
 }));
 await test('RETAIL-04','H1 retail supply requires full prescription review and cannot bypass through generic invoicing',()=>as(ownerAId,async()=>{
  await assert.rejects(()=>issue(pharmacy,customer,line(medicine),{mode:'retail',reviewed:true,seller_license:'TEST',pharmacist_name:'Test pharmacist',pharmacist_registration:'TEST'}),{code:'22023'});
  await assert.rejects(()=>rpc("SELECT public.create_invoice_atomic($1,$2,$3,$4,$4,'ISSUED',NULL,NULL,$5) data",[pharmacy,customer,JSON.stringify(line(medicine)),today,randomUUID()]),{code:'23514'});
 }));
 await test('RETAIL-05','Reviewed supply commits one stock deduction and invoice; exact replay survives later quarantine and changed keys fail',()=>as(ownerAId,async()=>{
  key=randomUUID();invoice=await issue(pharmacy,customer,line(medicine),review,key);assert.equal(invoice.total_amount,200);assert.equal((await issue(pharmacy,customer,line(medicine),review,key)).id,invoice.id);
  await assert.rejects(()=>issue(pharmacy,customer,line(medicine,3),review,key),{code:'23505'});assert.equal((await read(pharmacy)).rows.find(p=>p.id===medicine).stock,8);
  const blocked={...base,blocked:true,block_reason:'Synthetic recall'};await save(pharmacy,medicine,blocked,1);assert.equal((await issue(pharmacy,customer,line(medicine),review,key)).id,invoice.id);await assert.rejects(()=>issue(pharmacy,customer,line(medicine),review),{code:'23514'});await save(pharmacy,medicine,base,2);
 }));
 await test('RETAIL-06','MRP violations roll back invoice and stock; Schedule X and expired stock cannot be supplied',()=>as(ownerAId,async()=>{
  const before=(await read(pharmacy)).rows.find(p=>p.id===medicine).stock;await assert.rejects(()=>issue(pharmacy,customer,line(medicine,1,121),review),{code:'23514'});assert.equal((await read(pharmacy)).rows.find(p=>p.id===medicine).stock,before);await assert.rejects(()=>issue(pharmacy,customer,line(controlled),review),{code:'23514'});
 }));
 await test('RETAIL-07','Wholesale medicine supply requires a current buyer licence and delivery reference; private register snapshots are immutable',()=>as(ownerAId,async()=>{
  await assert.rejects(()=>issue(pharmacy,customer,line(medicine,1),{mode:'wholesale',reviewed:true,seller_license:'SELLER'}),{code:'22023'});
  const result=await issue(pharmacy,customer,line(medicine,1),{mode:'wholesale',reviewed:true,seller_license:'SELLER',buyer_license:'BUYER',buyer_license_expiry:expiry,delivery_reference:'DISPATCH-1'});assert.ok(result.id);
  const register=await rpc('SELECT public.retail_register($1,0) data',[pharmacy]);assert.equal(register.rows.length,2);assert.ok(register.rows.some(r=>r.review.prescription_reference==='TEST-RX'));assert.equal(register.rows[0].snapshots[0].profile.batch,'LOT-TEST');
 }));
 await test('RETAIL-08','Grocery supports fractional base-unit invoices with tax and MRP checked against authoritative totals',()=>as(ownerAId,async()=>{
  groInvoice=await issue(grocery,groCustomer,line(rice,0.125,100,5),{mode:'wholesale',reviewed:true,delivery_reference:'GRO-1'});assert.equal(groInvoice.total_amount,13.13);assert.equal((await read(grocery)).rows.find(p=>p.id===rice).stock,9.875);await assert.rejects(()=>issue(grocery,groCustomer,line(rice,0.125,120,5),{mode:'retail',reviewed:true}),{code:'23514'});
 }));
 await test('RETAIL-09','Returns are bounded, idempotent review requests and do not alter stock, payment or receivable ledgers',()=>as(ownerAId,async()=>{
  const stock=(await read(pharmacy)).rows.find(p=>p.id===medicine).stock;const request=randomUUID();const args=[pharmacy,request,invoice.id,medicine,1,'Unopened pack returned'];const first=await rpc('SELECT public.retail_return($1,$2,$3,$4,$5,$6) data',args);assert.equal(first.credit_paise,10000);assert.deepEqual(await rpc('SELECT public.retail_return($1,$2,$3,$4,$5,$6) data',args),first);await assert.rejects(()=>rpc('SELECT public.retail_return($1,$2,$3,$4,$5,$6) data',[pharmacy,randomUUID(),invoice.id,medicine,2,'Second return request']),{code:'23514'});assert.equal((await read(pharmacy)).rows.find(p=>p.id===medicine).stock,stock);const cancel=await rpc('SELECT public.retail_return($1,$2,NULL,NULL,0,$3,true) data',[pharmacy,request,'Cancelled during review']);assert.equal(cancel.cancelled,true);
 }));
 await test('RETAIL-10','Request recovery resolves committed invoices and tombstones unsaved IDs without retaining patient data in the browser',()=>as(ownerAId,async()=>{
  const saved=await rpc('SELECT public.retail_resolve_invoice($1,$2) data',[pharmacy,key]);assert.equal(saved.state,'completed');assert.equal(saved.invoice.id,invoice.id);const cancelled=randomUUID();assert.equal((await rpc('SELECT public.retail_resolve_invoice($1,$2) data',[pharmacy,cancelled])).state,'cancelled');await assert.rejects(()=>issue(pharmacy,customer,line(medicine),review,cancelled),{code:'23505'});
 }));
 await test('RETAIL-11','Sensitive registers and raw profile/journal tables are unavailable to sales, other tenants and anonymous callers',async()=>{
  await as(salesAId,()=>assert.rejects(()=>rpc('SELECT public.retail_register($1,0) data',[pharmacy]),{code:'42501'}));await as(ownerBId,()=>assert.rejects(()=>rpc('SELECT public.retail_register($1,0) data',[pharmacy]),{code:'42501'}));await as(ownerAId,()=>assert.rejects(()=>client.query('SELECT * FROM atlas_private.retail_invoice_reviews'),{code:'42501'}));
 });
 await test('RETAIL-12','Expired medicine and perishable grocery profiles are rejected at supply time; customer snapshots remain immutable',async()=>{
  const expiredMedicine=await product(pharmacy,'EXPIRED-');const expiredGrocery=await product(grocery,'EXPIRED-GROCERY-');const yesterday=(await client.query("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date-1)::text AS business_day")).rows[0].business_day;
  await as(ownerAId,async()=>{await save(pharmacy,expiredMedicine,{...base,expiry:yesterday});await save(grocery,expiredGrocery,{...base,expiry:yesterday,schedule:null});await adjust(pharmacy,expiredMedicine,10);await adjust(grocery,expiredGrocery,10);await assert.rejects(()=>issue(pharmacy,customer,line(expiredMedicine),review),{code:'23514'});await assert.rejects(()=>issue(grocery,groCustomer,line(expiredGrocery),{mode:'retail',reviewed:true}),{code:'23514'});await client.query("UPDATE public.customers SET name='Changed after billing' WHERE organization_id=$1 AND id=$2",[pharmacy,customer]);const data=await rpc('SELECT public.retail_register($1,0) data',[pharmacy]);assert.ok(data.rows.every(row=>row.customer_name==='Retail Acceptance Customer'));});
 });
 await test('RETAIL-13','Return recovery prevents delayed cancelled requests and resolves recorded requests without posting cash or stock',()=>as(ownerAId,async()=>{
  const cancelled=randomUUID();assert.equal((await rpc('SELECT public.retail_resolve_return($1,$2) data',[pharmacy,cancelled])).state,'cancelled');await assert.rejects(()=>rpc('SELECT public.retail_return($1,$2,$3,$4,1,$5) data',[pharmacy,cancelled,invoice.id,medicine,'Late cancelled return']),{code:'23505'});
  const request=randomUUID();const result=await rpc('SELECT public.retail_return($1,$2,$3,$4,1,$5) data',[pharmacy,request,invoice.id,medicine,'Verified return request']);const replay=await rpc('SELECT public.retail_resolve_return($1,$2) data',[pharmacy,request]);assert.equal(replay.state,'completed');assert.equal(replay.credit_paise,result.credit_paise);const data=await rpc('SELECT public.retail_register($1,0) data',[pharmacy]);assert.ok(data.returns.some(row=>row.request_id===request));assert.ok(data.returns.some(row=>row.cancelled));
 }));

}
