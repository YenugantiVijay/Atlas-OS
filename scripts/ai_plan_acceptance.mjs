import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createProductFixture } from './product-test-fixture.mjs';
export async function runAiPlanAcceptance({ client, withRoleContext, recordTest, orgAId }) {
 const org=await createProductFixture(client,orgAId,'general_retail'), user=randomUUID();
 await client.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[user,`${user}@example.test`]);
 await client.query('DELETE FROM public.memberships WHERE organization_id=$1',[org]);
 await client.query("INSERT INTO public.memberships(organization_id,user_id,role) VALUES($1,$2,'owner')",[org,user]);
 const as=fn=>withRoleContext(client,{userId:user},fn);
 const context=async()=> (await as(()=>client.query('SELECT public.atlas_ai_context($1) data',[org]))).rows[0].data;
 const reserve=()=>as(()=>client.query("SELECT public.atlas_ai_reserve($1,$2,'gemini-3.5-flash-lite',50)",[org,randomUUID()]));
 const tier=value=>client.query('UPDATE public.organization_subscriptions SET plan_tier=$2 WHERE organization_id=$1',[org,value]);
 const check=async(id,name,fn)=>{try{await fn();recordTest('AI-PLAN-'+id,name,true);}catch(error){recordTest('AI-PLAN-'+id,name,false,null,error);}};
 await check('01','Sprout cannot opt into or reserve AI; expired and trial subscriptions do not grant paid AI',async()=>{
  await tier('starter');assert.equal((await context()).eligible,false);
  await assert.rejects(as(()=>client.query('SELECT public.atlas_ai_set_enabled($1,true)',[org])),{code:'42501'});
  await assert.rejects(reserve(),{code:'42501'});
  await tier('professional');await client.query("UPDATE public.organization_subscriptions SET status='trialing' WHERE organization_id=$1",[org]);assert.equal((await context()).eligible,false);
  await client.query("UPDATE public.organization_subscriptions SET status='active',current_period_ends_at=now()-interval '1 day' WHERE organization_id=$1",[org]);assert.equal((await context()).eligible,false);
  await client.query("UPDATE public.organization_subscriptions SET current_period_ends_at=now()+interval '1 year' WHERE organization_id=$1",[org]);
 });
 await check('02','Stride gets 100 shared monthly questions and cannot call Summit tools directly',async()=>{
  await as(()=>client.query('SELECT public.atlas_ai_set_enabled($1,true)',[org]));
  const ctx=await context();assert.equal(ctx.eligible,true);assert.equal(ctx.monthlyLimit,100);assert.equal(ctx.advanced,false);
  const reset=(await client.query("SELECT (date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')+interval '1 month') AT TIME ZONE 'Asia/Kolkata' expected")).rows[0].expected;
  assert.equal(new Date(ctx.resetAt).toISOString(),reset.toISOString());

  for(const tool of ['findPotentialDuplicatePayments','validateInvoiceTaxBreakdown'])await assert.rejects(as(()=>client.query('SELECT public.atlas_ai_read($1,$2,$3)',[org,tool,{}])),{code:'42501'});
  await client.query("INSERT INTO atlas_private.ai_requests(request_id,organization_id,user_id,model,status,created_at) SELECT gen_random_uuid(),$1,$2,'gemini-3.5-flash-lite','success',date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' FROM generate_series(1,100)",[org,user]);
  assert.equal((await context()).monthlyRemaining,0);await assert.rejects(reserve(),{code:'54000'});
  await client.query('DELETE FROM atlas_private.ai_requests WHERE organization_id=$1',[org]);
 });
 await check('03','Summit has no fixed monthly cap but its 50/day fair-use limit cannot be raised by a caller',async()=>{
  await tier('enterprise_network');const ctx=await context();assert.equal(ctx.advanced,true);assert.equal(ctx.monthlyLimit,null);assert.equal(ctx.dailyLimit,50);
  await client.query("INSERT INTO atlas_private.ai_requests(request_id,organization_id,user_id,model,status,created_at) SELECT gen_random_uuid(),$1,$2,'gemini-3.5-flash-lite','success',now()-interval '2 minutes' FROM generate_series(1,49)",[org,user]);
  await reserve();await assert.rejects(reserve(),{code:'54000'});
  await client.query('DELETE FROM atlas_private.ai_requests WHERE organization_id=$1',[org]);
 });
 await check('04','Downgrading removes advanced access immediately and People never inherits ERP AI',async()=>{
  await tier('professional');assert.equal((await context()).advanced,false);
  await assert.rejects(as(()=>client.query("SELECT public.atlas_ai_read($1,'findPotentialDuplicatePayments','{}')",[org])),{code:'42501'});
  const company=await createProductFixture(client,org,'company_workforce');
  await client.query("UPDATE public.organization_subscriptions SET plan_tier='enterprise_network' WHERE organization_id=$1",[company]);
  await assert.rejects(as(()=>client.query('SELECT public.atlas_ai_context($1)',[company])),{code:'42501'});
 });
}
