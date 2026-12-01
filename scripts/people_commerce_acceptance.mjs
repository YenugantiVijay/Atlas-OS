import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createProductFixture} from './product-test-fixture.mjs';
export async function runPeopleCommerceAcceptance({client,withRoleContext,recordTest,orgAId,ownerAId,ownerBId}) {
 const org=await createProductFixture(client,orgAId,'company_workforce');
 const as=(user,fn)=>withRoleContext(client,{userId:user},fn);
 const customer=(action,data={})=>as(ownerAId,()=>client.query('SELECT public.people_commerce($1,$2,$3) data',[org,action,data]).then(r=>r.rows[0].data));
 const owner=(await client.query('SELECT user_id FROM atlas_private.owner_console_accounts ORDER BY slot LIMIT 1')).rows[0].user_id;
 const today=(await client.query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text today")).rows[0].today;
 const review=(action,data={})=>as(owner,()=>client.query('SELECT public.people_payment_review($1,$2) data',[action,{...(action==='approve'?{paid_on:today}:{}),...data}]).then(r=>r.rows[0].data));
 const check=async(id,name,fn)=>{try{await fn();recordTest('PEOPLE-COMMERCE-'+id,name,true);}catch(error){recordTest('PEOPLE-COMMERCE-'+id,name,false,null,error);}};
 await client.query("UPDATE public.organization_subscriptions SET status='trialing' WHERE organization_id=$1",[org]);
 await check('01','Trial grants exactly two calendar months once per verified company identity',async()=>{
  await customer('trial');const first=(await customer('status')).trial;assert.ok(first);
  const expected=(await client.query("SELECT ((starts_at AT TIME ZONE 'Asia/Kolkata')+interval '2 months') AT TIME ZONE 'Asia/Kolkata' expected FROM atlas_private.people_trials WHERE organization_id=$1",[org])).rows[0].expected;
  assert.equal(new Date(first.endsAt).toISOString(),expected.toISOString());
  await customer('trial');assert.deepEqual((await customer('status')).trial,first);
  const second=await createProductFixture(client,orgAId,'company_workforce');await client.query("UPDATE public.organization_subscriptions SET status='trialing' WHERE organization_id=$1",[second]);
  await assert.rejects(as(ownerAId,()=>client.query("SELECT public.people_commerce($1,'trial','{}')",[second])),{code:'42501'});
  await assert.rejects(as(ownerBId,()=>client.query("SELECT public.people_commerce($1,'status','{}')",[org])),{code:'42501'});
 });
 const order=randomUUID();
 await check('02','Selecting and declaring payment never activates a subscription or unlocks company branding',async()=>{
  await assert.rejects(customer('order',{id:order,cycle:'lifetime',amount:1}),{code:'22023'});
  await customer('order',{id:order,cycle:'lifetime'});await customer('order',{id:order,cycle:'lifetime'});
  await customer('payment',{id:order,reference:'PEOPLE-TEST-'+order});
  const status=await customer('status');assert.equal(status.orders.length,1);assert.equal(status.orders[0].status,'submitted');assert.equal(status.subscription.status,'trialing');assert.equal(status.brandingAllowed,false);
  await assert.rejects(customer('branding',{name:'Unpaid branding',logo:'',email:'',phone:'',address:''}),{code:'42501'});
  await assert.rejects(as(ownerAId,()=>client.query("UPDATE public.organizations SET name='Unpaid bypass' WHERE id=$1",[org])),{code:'42501'});
  await assert.rejects(as(ownerAId,()=>client.query("SELECT public.people_payment_review('list','{}')")),{code:'42501'});
 });
 await check('03','Private owner confirmation atomically records paid access; exact amount and current order are required',async()=>{
  const row=(await review('list')).find(row=>row.id===order);assert.ok(row);
  await assert.rejects(review('approve',{id:order,updated_at:row.updated_at,confirmed:false,received_amount:29990}),{code:'22023'});
  await assert.rejects(review('approve',{id:order,updated_at:row.updated_at,confirmed:true,received_amount:1}),{code:'22023'});
  await review('approve',{id:order,updated_at:row.updated_at,confirmed:true,received_amount:29990});
  const status=await customer('status');assert.equal(status.subscription.status,'active');assert.equal(status.subscription.lifetime,true);assert.equal(status.subscription.endsAt,null);assert.equal(status.brandingAllowed,true);
  assert.equal((await as(ownerAId,()=>client.query('SELECT public.can_write_organization_operations($1) allowed',[org]))).rows[0].allowed,true);
  await assert.rejects(review('approve',{id:order,updated_at:row.updated_at,confirmed:true,received_amount:29990}),{code:'40001'});
  assert.equal(Number((await client.query('SELECT count(*) FROM atlas_private.atlas_plan_purchases WHERE organization_id=$1',[org])).rows[0].count),1);
  assert.equal((await client.query('SELECT product FROM atlas_private.atlas_plan_purchases WHERE organization_id=$1',[org])).rows[0].product,'people_orbit');
  await assert.rejects(as(ownerAId,()=>client.query('SELECT public.get_dashboard_metrics($1,current_date)',[org])),{code:'42501'});
 });
 await check('04','Paid branding accepts bounded raster logos and never permits foreign-workspace changes',async()=>{
  await customer('branding',{name:'Paid fictional company',logo:'data:image/png;base64,aGVsbG8=',email:'company@example.test',phone:'',address:'Fictional address'});
  assert.equal((await client.query('SELECT name FROM public.organizations WHERE id=$1',[org])).rows[0].name,'Paid fictional company');
  await assert.rejects(customer('branding',{name:'Company',logo:'data:image/svg+xml;base64,PHN2Zz4=',email:'',phone:'',address:''}),{code:'22023'});
  await assert.rejects(customer('branding',{name:'Company',logo:'https://tracker.example.test/logo.png',email:'',phone:'',address:''}),{code:'22023'});
 });
 await check('05','People Orbit enforces its 25 staff-record scope on the server',async()=>{
  await client.query("INSERT INTO public.staff_profiles(id,organization_id,display_name,joining_on) SELECT gen_random_uuid(),$1,'Plan test '||n,current_date FROM generate_series(1,25)n",[org]);
  await assert.rejects(client.query("INSERT INTO public.staff_profiles(id,organization_id,display_name,joining_on) VALUES($1,$2,'Overflow staff',current_date)",[randomUUID(),org]),{code:'54000'});
 });
 await check('06','Monthly and yearly verified renewals use calendar periods and preserve existing paid time',async()=>{
  const renewal=await createProductFixture(client,orgAId,'company_workforce');
  for(const [cycle,amount] of [['monthly',799],['yearly',7990]]){
   const before=(await client.query('SELECT current_period_ends_at FROM public.organization_subscriptions WHERE organization_id=$1',[renewal])).rows[0].current_period_ends_at;
   const id=randomUUID();
   await as(ownerAId,()=>client.query("SELECT public.people_commerce($1,'order',$2)",[renewal,{id,cycle}]));
   await as(ownerAId,()=>client.query("SELECT public.people_commerce($1,'payment',$2)",[renewal,{id,reference:'RENEWAL-'+id}]));
   const row=(await review('list')).find(row=>row.id===id);assert.ok(row);
   await review('approve',{id,updated_at:row.updated_at,confirmed:true,received_amount:amount});
   const expected=(await client.query("SELECT (($1::timestamptz AT TIME ZONE 'Asia/Kolkata')+CASE WHEN $2='yearly' THEN interval '1 year' ELSE interval '1 month' END) AT TIME ZONE 'Asia/Kolkata' expected",[before,cycle])).rows[0].expected;
   const after=(await client.query('SELECT current_period_ends_at FROM public.organization_subscriptions WHERE organization_id=$1',[renewal])).rows[0].current_period_ends_at;
   assert.equal(after.toISOString(),expected.toISOString());
  }
 });

 await check('07','A cancelled or previously paid company cannot reactivate through the free-trial endpoint',async()=>{
  const cancelled=await createProductFixture(client,orgAId,'company_workforce');
  await client.query("UPDATE public.organization_subscriptions SET status='canceled' WHERE organization_id=$1",[cancelled]);
  await assert.rejects(as(ownerAId,()=>client.query("SELECT public.people_commerce($1,'trial','{}')",[cancelled])),{code:'42501',message:/Trial requires/});
  const row=(await client.query('SELECT status FROM public.organization_subscriptions WHERE organization_id=$1',[cancelled])).rows[0];assert.equal(row.status,'canceled');
 });

}
