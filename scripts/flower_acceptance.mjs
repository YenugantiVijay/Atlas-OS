import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createProductFixture} from './product-test-fixture.mjs';

export async function runFlowerAcceptance({client,withRoleContext,recordTest,orgAId,ownerAId,ownerBId,salesAId}) {
 const org=await createProductFixture(client,orgAId,'flower_trade');
 const as=(user,fn)=>withRoleContext(client,{userId:user},fn);
 const test=async(id,name,fn)=>{try{await fn();recordTest(id,name,true);}catch(e){recordTest(id,name,false,null,e);}};
 const rpc=async(sql,args)=>(await client.query(sql,args)).rows[0].data;
 const dates=(await client.query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text today,((now() AT TIME ZONE 'Asia/Kolkata')::date+3)::text cutoff")).rows[0];
 const customer=(await client.query("INSERT INTO public.customers(organization_id,name) VALUES($1,'Fictional Flower Customer') RETURNING id",[org])).rows[0].id;
 const product=async(sku,uom='Nos')=>(await client.query("INSERT INTO public.products(organization_id,sku,name,category,uom,purchase_cost,selling_price,tax_rate) VALUES($1,$2,$2,'Cut Flowers',$3,5,10,0) RETURNING id",[org,sku,uom])).rows[0].id;
 const rose=await product('FLOWER-ROSE');const old=await product('FLOWER-OLD');const loose=await product('FLOWER-LOOSE','Kg');
 const profile={batch:'LOT-A',expiry:dates.cutoff,mrp_paise:null,manufacturer:'Fictional grower',barcode:'',pack_quantity:1,medicine_name:'',strength:'',form:'',schedule:null,storage:'Cool storage; inspect before sale',perishable:true,blocked:false,block_reason:''};
 const save=(id,data=profile,revision=0)=>rpc('SELECT public.save_retail_product($1,$2,$3,$4) data',[org,id,revision,data]);
 const read=()=>rpc("SELECT public.retail_products($1,'',0) data",[org]);
 const lines=(id,quantity=2,price=10)=>[{productId:id,quantity,unitPrice:price,discountPercent:0,taxRate:0}];
 const sale=(items,key=randomUUID())=>rpc('SELECT public.retail_issue_invoice($1,$2,$3,$4,$5,$6,$6) data',[org,customer,JSON.stringify(items),{mode:'retail',reviewed:true},key,dates.today]);
 const direct=(items)=>rpc("SELECT public.create_invoice_atomic($1,$2,$3,$4,$4,'ISSUED',NULL,NULL,$5) data",[org,customer,JSON.stringify(items),dates.today,randomUUID()]);
 await test('FLOWER-01','Flower product binding and tenant/role boundaries are enforced',async()=>{
  await as(ownerAId,async()=>assert.equal((await read()).tool,'flowers'));
  await as(ownerBId,()=>assert.rejects(read,{code:'42501'}));
  await withRoleContext(client,{role:'anon'},()=>assert.rejects(read,{code:'42501'}));
  await as(salesAId,()=>assert.rejects(()=>save(rose),{code:'42501'}));
 });
 await test('FLOWER-02','Fresh flower profiles require lot, cutoff and perishable control',()=>as(ownerAId,async()=>{
  for(const data of [{...profile,batch:''},{...profile,expiry:null},{...profile,perishable:false}])await assert.rejects(()=>save(rose,data),{code:'22023'});
  await save(rose);await save(old,{...profile,batch:'OLD',expiry:dates.today});await save(loose,{...profile,batch:'LOOSE'});
  for(const id of [rose,old,loose])await client.query("SELECT public.record_stock_adjustment($1,$2,10,'Fictional flower opening',$3)",[org,id,randomUUID()]);
 }));
 await test('FLOWER-03','Issuance and retries deduct flower stock exactly once and preserve invoice totals',()=>as(ownerAId,async()=>{
  const key=randomUUID();const first=await sale(lines(rose),key);assert.equal(first.total_amount,20);
  assert.equal((await sale(lines(rose),key)).id,first.id);assert.equal((await read()).rows.find(p=>p.id===rose).stock,8);
  await assert.rejects(()=>sale(lines(rose,3),key),{code:'23505'});
 }));
 await test('FLOWER-04','Cutoff/quarantine controls apply even through generic invoicing',()=>as(ownerAId,async()=>{
  await assert.rejects(()=>sale(lines(old)),{code:'23514'});await assert.rejects(()=>direct(lines(old)),{code:'23514'});
  await save(rose,{...profile,blocked:true,block_reason:'Wilted flowers held for review'},1);
  await assert.rejects(()=>sale(lines(rose)),{code:'23514'});await assert.rejects(()=>direct(lines(rose)),{code:'23514'});
  await save(rose,profile,2);
 }));
 await test('FLOWER-05','Flower lot identity cannot be changed after stock and stale writes are rejected',()=>as(ownerAId,async()=>{
  await assert.rejects(()=>save(rose,{...profile,batch:'OTHER'},3),{code:'23514'});
  await assert.rejects(()=>save(rose,{...profile,storage:'Changed'},0),{code:'40001'});
 }));
 await test('FLOWER-06','Whole flower units reject fractions; loose flower billing keeps measured quantity',()=>as(ownerAId,async()=>{
  await assert.rejects(()=>sale(lines(rose,.5)),{code:'22023'});
  const invoice=await sale(lines(loose,.125,100));assert.equal(invoice.total_amount,12.5);
  assert.equal((await read()).rows.find(p=>p.id===loose).stock,9.875);
 }));
 await test('FLOWER-07','Insufficient flower stock cannot create an invoice or reduce stock below zero',()=>as(ownerAId,async()=>{
  const before=(await read()).rows.find(p=>p.id===rose).stock;
  await assert.rejects(()=>sale(lines(rose,1000)));assert.equal((await read()).rows.find(p=>p.id===rose).stock,before);
 }));
 await test('FLOWER-08','Customer account accepts flower enquiries and opted-in interest without granting access',()=>as(ownerAId,async()=>{
  const before=Number((await client.query('SELECT count(*) FROM public.memberships')).rows[0].count);
  await rpc('SELECT public.atlas_account_request($1,$2) data',['enquiry',{id:randomUUID(),product:'flowers',plan:'starter',billing:'monthly',kind:'quote',note:'Fictional florist'}]);
  await rpc('SELECT public.atlas_account_request($1,$2) data',['profile',{display_name:'Fictional florist',company_name:'Flower fixture',activity_consent:true}]);
  await rpc('SELECT public.atlas_account_request($1,$2) data',['activity',{product:'flowers',event:'product_view'}]);
  assert.equal(Number((await client.query('SELECT count(*) FROM public.memberships')).rows[0].count),before);
 }));

}
