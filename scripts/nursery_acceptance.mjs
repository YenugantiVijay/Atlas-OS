import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createProductFixture} from './product-test-fixture.mjs';

export async function runNurseryAcceptance({client,withRoleContext,recordTest,orgAId,ownerAId,ownerBId,salesAId}) {
 const org=await createProductFixture(client,orgAId,'nursery_trade');
 const flowers=await createProductFixture(client,orgAId,'flower_trade');
 const as=(user,fn)=>withRoleContext(client,{userId:user},fn);
 const test=async(id,name,fn)=>{try{await fn();recordTest(id,name,true);}catch(e){recordTest(id,name,false,null,e);}};
 const rpc=async(sql,args)=>(await client.query(sql,args)).rows[0].data;
 const today=(await client.query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text today")).rows[0].today;
 const customer=(await client.query("INSERT INTO public.customers(organization_id,name) VALUES($1,'Fictional Nursery Customer') RETURNING id",[org])).rows[0].id;
 const product=async(sku,uom='Nos')=>(await client.query("INSERT INTO public.products(organization_id,sku,name,category,uom,purchase_cost,selling_price,tax_rate) VALUES($1,$2,$2,'Nursery',$3,5,10,0) RETURNING id",[org,sku,uom])).rows[0].id;
 const plant=await product('NURSERY-PLANT');const seed=await product('NURSERY-SEED','Packs');const soil=await product('NURSERY-SOIL','Kg');
 const profile={batch:'',expiry:null,mrp_paise:null,manufacturer:'Fictional grower',barcode:'',pack_quantity:1,medicine_name:'',strength:'',form:'',schedule:null,storage:'Review water and light requirements',perishable:false,blocked:false,block_reason:'',stock_kind:'plant',botanical_name:'Rose',variety:'Red',pot_size:'6 inch',growth_stage:'ready',care_notes:'Inspect soil moisture before watering'};
 const save=(id,data=profile,revision=0)=>rpc('SELECT public.save_retail_product($1,$2,$3,$4) data',[org,id,revision,data]);
 const read=()=>rpc("SELECT public.retail_products($1,'',0) data",[org]);
 const lines=(id,quantity=2,price=10)=>[{productId:id,quantity,unitPrice:price,discountPercent:0,taxRate:0}];
 const sale=(items,key=randomUUID())=>rpc('SELECT public.retail_issue_invoice($1,$2,$3,$4,$5,$6,$6) data',[org,customer,JSON.stringify(items),{mode:'retail',reviewed:true},key,today]);
 const direct=items=>rpc("SELECT public.create_invoice_atomic($1,$2,$3,$4,$4,'ISSUED',NULL,NULL,$5) data",[org,customer,JSON.stringify(items),today,randomUUID()]);
 await test('NURSERY-01','Nursery product is separate from flowers and tenant/role boundaries remain enforced',async()=>{
  await as(ownerAId,async()=>{assert.equal((await read()).tool,'nursery');assert.equal((await rpc("SELECT public.retail_products($1,'',0) data",[flowers])).tool,'flowers');});
  await as(ownerBId,()=>assert.rejects(read,{code:'42501'}));await withRoleContext(client,{role:'anon'},()=>assert.rejects(read,{code:'42501'}));
  await as(salesAId,()=>assert.rejects(()=>save(plant),{code:'42501'}));
 });
 await test('NURSERY-02','Living plants require identity and stage but never a forced expiry',()=>as(ownerAId,async()=>{
  for(const data of [{...profile,stock_kind:'unknown'},{...profile,botanical_name:''},{...profile,pot_size:''},{...profile,growth_stage:'automatic'}])await assert.rejects(()=>save(plant,data),{code:'22023'});
  const saved=await save(plant);assert.equal(saved.profile.expiry,null);assert.equal(saved.profile.perishable,false);assert.equal(saved.profile.botanical_name,'Rose');
  for(const term of ['Rose','6 inch','ready'])assert.equal((await rpc('SELECT public.retail_products($1,$2,0) data',[org,term])).rows[0].id,plant);
  await assert.rejects(()=>rpc('SELECT public.save_retail_product($1,$2,$3,$4) data',[flowers,plant,0,profile]),{code:'22023'});
 }));
 await test('NURSERY-03','Dated nursery supplies need expiry/lot controls; nonperishable soil does not',()=>as(ownerAId,async()=>{
  const supply={...profile,stock_kind:'seed',botanical_name:'',variety:'',pot_size:'',growth_stage:'',care_notes:'As labelled',perishable:true};
  await assert.rejects(()=>save(seed,supply),{code:'22023'});await assert.rejects(()=>save(seed,{...supply,expiry:today}),{code:'22023'});
  await save(seed,{...supply,batch:'SEED-LOT',expiry:today});
  await save(soil,{...supply,stock_kind:'growing_medium',perishable:false,expiry:null});
  for(const id of [plant,seed,soil])await client.query("SELECT public.record_stock_adjustment($1,$2,10,'Fictional nursery opening',$3)",[org,id,randomUUID()]);
 }));
 await test('NURSERY-04','Healthy plants without expiry can be invoiced; identical retries deduct stock once',()=>as(ownerAId,async()=>{
  const key=randomUUID();const invoice=await sale(lines(plant),key);assert.equal(invoice.total_amount,20);
  assert.equal((await sale(lines(plant),key)).id,invoice.id);assert.equal((await read()).rows.find(p=>p.id===plant).stock,8);
  await assert.rejects(()=>sale(lines(plant,3),key),{code:'23505'});
 }));
 await test('NURSERY-05','Expired supplies and held plants cannot bypass controls through generic invoicing',()=>as(ownerAId,async()=>{
  await assert.rejects(()=>sale(lines(seed)),{code:'23514'});await assert.rejects(()=>direct(lines(seed)),{code:'23514'});
  await save(plant,{...profile,blocked:true,block_reason:'Plant disease inspection pending'},1);
  await assert.rejects(()=>sale(lines(plant)),{code:'23514'});await assert.rejects(()=>direct(lines(plant)),{code:'23514'});
  await save(plant,profile,2);
 }));
 await test('NURSERY-06','Recorded plant identity is immutable; manual stage and care updates remain revision controlled',()=>as(ownerAId,async()=>{
  await assert.rejects(()=>save(plant,{...profile,pot_size:'12 inch'},3),{code:'23514'});
  await assert.rejects(()=>save(plant,{...profile,botanical_name:'Jasmine'},3),{code:'23514'});
  const changed={...profile,growth_stage:'mature',care_notes:'Manually reviewed condition'};
  await save(plant,changed,3);await assert.rejects(()=>save(plant,{...changed,care_notes:'Stale update'},3),{code:'40001'});
 }));
 await test('NURSERY-07','Counted plants reject fractions while measured soil quantities remain exact',()=>as(ownerAId,async()=>{
  await assert.rejects(()=>sale(lines(plant,.5)),{code:'22023'});assert.equal((await sale(lines(soil,.125,100))).total_amount,12.5);
  assert.equal((await read()).rows.find(p=>p.id===soil).stock,9.875);
  const before=(await read()).rows.find(p=>p.id===plant).stock;await assert.rejects(()=>sale(lines(plant,999)));assert.equal((await read()).rows.find(p=>p.id===plant).stock,before);
 }));
 await test('NURSERY-08','Nursery customer enquiries and opt-in interests do not activate subscriptions',()=>as(ownerAId,async()=>{
  const before=Number((await client.query('SELECT count(*) FROM public.organization_subscriptions')).rows[0].count);
  await rpc('SELECT public.atlas_account_request($1,$2) data',['enquiry',{id:randomUUID(),product:'nursery',plan:'starter',billing:'monthly',kind:'quote',note:'Fictional nursery'}]);
  await rpc('SELECT public.atlas_account_request($1,$2) data',['profile',{display_name:'Fictional nursery',company_name:'Nursery fixture',activity_consent:true}]);
  await rpc('SELECT public.atlas_account_request($1,$2) data',['activity',{product:'nursery',event:'product_view'}]);
  assert.equal(Number((await client.query('SELECT count(*) FROM public.organization_subscriptions')).rows[0].count),before);
 }));
}
