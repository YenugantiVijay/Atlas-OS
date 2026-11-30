import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createProductFixture} from './product-test-fixture.mjs';
export async function runCompanyProductAcceptance({client,withRoleContext,recordTest,orgAId,ownerAId,ownerBId,salesAId}){
 const org=await createProductFixture(client,orgAId,'company_workforce');const second=await createProductFixture(client,orgAId,'company_workforce');
 const as=(user,fn)=>withRoleContext(client,{userId:user,role:user?'authenticated':'anon'},fn);const owner=fn=>as(ownerAId,fn);const staffAs=fn=>as(salesAId,fn);
 const check=async(id,name,fn)=>{try{await fn();recordTest('COMPANY-'+id,name,true);}catch(e){recordTest('COMPANY-'+id,name,false,null,e);}};
 const access=(id,tool,portal)=>client.query('SELECT public.atlas_portal_access($1,$2,$3) result',[id,tool,portal]).then(r=>r.rows[0].result);
 await check('01','Company category binds to its own product and refuses ERP or school entry',async()=>{
  assert.equal((await owner(()=>access(org,'company','owner'))).allowed,true);
  for(const tool of ['electrical','school','grocery','ice-cream-stalls'])assert.equal((await owner(()=>access(org,tool,'owner'))).allowed,false);
  assert.equal((await owner(()=>access(orgAId,'company','owner'))).allowed,false);
  await assert.rejects(owner(()=>client.query("SELECT public.self_declare_organization_eligibility($1,'general_retail',false,ARRAY['General Merchandise'])",[org])),{code:'22023'});
 });
 await check('02','Unassigned members cannot open company workspace or HR portals',async()=>{
  for(const portal of ['workspace','owner','hr','team_lead','employee'])assert.equal((await staffAs(()=>access(org,'company',portal))).allowed,false);
  await assert.rejects(as(ownerBId,()=>access(org,'company','owner')),{code:'42501'});
  await assert.rejects(as(null,()=>access(org,'company','owner')),{code:'42501'});
 });
 await check('03','Company owner can manage staff and payroll without accessing trading records',async()=>{
  const d=(await owner(()=>client.query("SELECT public.payroll_read($1,'runs',0) result",[org]))).rows[0].result;assert.equal(d.count,0);
  assert.equal((await owner(()=>client.query('SELECT * FROM public.products WHERE organization_id=$1',[org]))).rowCount,0);
  await assert.rejects(owner(()=>client.query('SELECT public.get_dashboard_metrics($1,current_date)',[org])),{code:'42501'});
  await assert.rejects(owner(()=>client.query('SELECT public.get_product_stock_levels($1)',[org])),{code:'42501'});
  await assert.rejects(owner(()=>client.query('SELECT public.get_customer_receivables($1)',[org])),{code:'42501'});
  await assert.rejects(owner(()=>client.query("SELECT public.create_sales_order_atomic($1,$2,current_date,'[]'::jsonb,NULL,NULL,$3)",[org,randomUUID(),randomUUID()])),{code:'42501'});
 });
 await check('04','Spoofed and omitted product headers cannot unlock trading RPCs',async()=>{
  await owner(async()=>{
   try {for(const value of ['{}','{"x-atlas-product":"electrical"}','{"x-atlas-product":"company"}']){
    await client.query("SELECT set_config('request.headers',$1,false)",[value]);
    await assert.rejects(()=>client.query('SELECT public.get_product_stock_levels($1)',[org]),{code:'42501'});
   }} finally {await client.query("SELECT set_config('request.headers','{}',false)");}
  });
 });
 const staff=randomUUID(),location=randomUUID();
 await owner(()=>client.query("INSERT INTO public.staff_locations(id,organization_id,name) VALUES($1,$2,'Company office')",[location,org]));
 await owner(()=>client.query("SELECT public.add_staff_profile($1,$2,'Company staff','2025-01-01',ARRAY[$3]::uuid[])",[org,staff,location]));
 await owner(()=>client.query('SELECT public.link_staff_employee($1,$2,$3,true)',[org,staff,salesAId]));
 await check('05','Company employee and explicit team grants stay scoped to one company',async()=>{
  assert.equal((await staffAs(()=>access(org,'company','employee'))).allowed,true);
  await owner(()=>client.query("SELECT public.people_command($1,'grant',$2)",[org,{user_id:salesAId,capability:'team_lead',active:true}]));
  assert.equal((await staffAs(()=>access(org,'company','team_lead'))).allowed,true);
  assert.equal((await staffAs(()=>access(second,'company','team_lead'))).allowed,false);
  const own=(await staffAs(()=>client.query("SELECT public.people_read($1,'employee',0) result",[org]))).rows[0].result;assert.equal(own.rows[0].id,staff);
  await assert.rejects(staffAs(()=>client.query("SELECT public.payroll_read($1,'runs',0)",[org])),{code:'42501'});
 });
 await check('06','Company HR and payroll continue working under the bound product header',async()=>{
  await owner(async()=>{
   try{await client.query("SELECT set_config('request.headers',$1,false)",['{"x-atlas-product":"company"}']);
   const d=(await client.query("SELECT public.people_read($1,'hr',0) result",[org])).rows[0].result;assert.equal(d.count,1);
   await client.query("SELECT public.payroll_command($1,'save',$2)",[org,{id:randomUUID(),staff_id:staff,period:'2026-01-01',inputs:{gross:100000,wage_basis:100000,method:'cash',pf:0,esi:0,tds:0,pt:0,other:0}}]);}finally{await client.query("SELECT set_config('request.headers','{}',false)");}
  });
 });
}
