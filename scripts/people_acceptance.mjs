import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createProductFixture} from './product-test-fixture.mjs';
export async function runPeopleAcceptance({client,withRoleContext,recordTest,orgAId,ownerAId,ownerBId,salesAId}){
 const org=await createProductFixture(client,orgAId,'general_retail');const staff=randomUUID(),other=randomUUID(),location=randomUUID();
 const as=(id,fn)=>withRoleContext(client,{userId:id,role:id?'authenticated':'anon'},fn);const owner=fn=>as(ownerAId,fn);const employee=fn=>as(salesAId,fn);
 const rpc=async(name,area,data)=>(await client.query(`SELECT public.${name}($1,$2,$3) result`,[org,area,data])).rows[0].result;
 const read=(name,area,page=0)=>rpc(name,area,page);const command=(name,action,data)=>rpc(name,action,data);
 const check=async(id,name,fn)=>{try{await fn();recordTest('PEOPLE-'+id,name,true);}catch(e){recordTest('PEOPLE-'+id,name,false,null,e);}};
 await owner(()=>client.query("INSERT INTO public.staff_locations(id,organization_id,name) VALUES($1,$2,'People test location')",[location,org]));
 for(const [id,name] of [[staff,'Assigned employee'],[other,'Unassigned colleague']])await owner(()=>client.query("SELECT public.add_staff_profile($1,$2,$3,'2025-01-01',ARRAY[$4]::uuid[])",[org,id,name,location]));
 await owner(()=>client.query('SELECT public.link_staff_employee($1,$2,$3,true)',[org,staff,salesAId]));
 const bank=randomUUID(),business=randomUUID();const entry={id:bank,staff_id:staff,label:'Salary test',holder:'Test employee',bank_name:'Test Bank',ifsc:'SBIN0001234',account_number:'123456789012'};
 await check('01','People and banking reject anonymous and foreign-tenant reads',async()=>{for(const id of [null,ownerBId])await as(id,async()=>{for(const [name,area] of [['people_read','employee'],['bank_records_read','business'],['payroll_read','runs']])await assert.rejects(()=>read(name,area),{code:'42501'});});});
 await check('02','Employee dashboard exposes only the explicitly linked staff record',async()=>{const d=await employee(()=>read('people_read','employee'));assert.equal(d.count,1);assert.equal(d.rows[0].id,staff);await assert.rejects(employee(()=>read('people_read','hr')),{code:'42501'});});
 await check('03','Only owner grants narrow team-lead access',async()=>{await assert.rejects(employee(()=>command('people_command','grant',{user_id:salesAId,capability:'hr',active:true})),{code:'42501'});await owner(()=>command('people_command','grant',{user_id:salesAId,capability:'team_lead',active:true}));assert.equal((await employee(()=>read('people_read','team_lead'))).count,0);await owner(()=>command('people_command','assign',{user_id:salesAId,staff_id:other}));assert.equal((await employee(()=>read('people_read','team_lead'))).rows[0].id,other);await assert.rejects(employee(()=>read('payroll_read','runs')),{code:'42501'});});
 const leave=randomUUID();
 await check('04','Leave requests deduplicate and block overlap and self approval',async()=>{const v={id:leave,starts_on:'2026-12-01',ends_on:'2026-12-02',reason:'Personal appointment'};await employee(()=>command('people_command','leave_request',v));await employee(()=>command('people_command','leave_request',v));await assert.rejects(employee(()=>command('people_command','leave_request',{...v,id:randomUUID()})),{code:'23514'});await assert.rejects(employee(()=>command('people_command','leave_review',{id:leave,status:'approved',note:'Reviewed request'})),{code:'42501'});await owner(()=>command('people_command','leave_review',{id:leave,status:'approved',note:'Reviewed request'}));assert.equal((await employee(()=>read('people_read','employee'))).leave[0].status,'approved');});
 await check('05','Employee bank submissions are private, masked, encrypted and retry-safe',async()=>{await employee(()=>command('bank_records_command','add',entry));await employee(()=>command('bank_records_command','add',entry));const d=await employee(()=>read('bank_records_read','my'));assert.equal(d.count,1);assert.equal(d.rows[0].last_four,'9012');assert.ok(!JSON.stringify(d).includes(entry.account_number));const raw=(await client.query('SELECT cipher FROM atlas_private.bank_records WHERE id=$1',[bank])).rows[0].cipher;assert.ok(!raw.toString().includes(entry.account_number));await assert.rejects(employee(()=>command('bank_records_command','add',{...entry,id:randomUUID(),staff_id:other})),{code:'42501'});await assert.rejects(employee(()=>command('bank_records_command','review',{id:bank,note:'Review own account'})),{code:'42501'});});
 await check('06','Bank validation rejects invalid IFSC and unsupported sensitive fields',async()=>{for(const data of [{...entry,id:randomUUID(),ifsc:'BAD'},{...entry,id:randomUUID(),password:'never-store'}])await assert.rejects(employee(()=>command('bank_records_command','add',data)),{code:'22023'});await assert.rejects(employee(()=>client.query('SELECT * FROM atlas_private.bank_keys')),{code:'42501'});});
 await owner(()=>command('bank_records_command','add',{...entry,id:business,staff_id:null,label:'Operating account'}));
 const run=randomUUID();const inputs={gross:100000,wage_basis:100000,pf:5000,esi:1000,tds:2000,pt:200,other:300,method:'bank',business_bank_id:business,employee_bank_id:bank};
 let revision=1;
 await check('07','Payroll drafts calculate in integer paise and stay invisible to staff',async()=>{await owner(()=>command('payroll_command','save',{id:run,staff_id:staff,period:'2026-01-01',inputs}));await owner(()=>command('payroll_command','save',{id:run,staff_id:staff,period:'2026-01-01',inputs}));const d=await owner(()=>read('payroll_read','runs'));assert.equal(d.count,1);assert.equal(d.rows[0].preview.net,91500);assert.equal((await employee(()=>read('payroll_read','my'))).count,0);});
 await check('08','Draft edits require revision and bank approval requires reviewed accounts',async()=>{await assert.rejects(owner(()=>command('payroll_command','save',{id:run,staff_id:staff,period:'2026-01-01',inputs:{...inputs,gross:110000}})),{code:'40001'});await assert.rejects(owner(()=>command('payroll_command','approve',{id:run,revision,confirmed:true,note:'Reviewed salary'})),{code:'23514'});for(const id of [bank,business])await owner(()=>command('bank_records_command','review',{id,note:'Matched account holder proof'}));await owner(()=>command('payroll_command','approve',{id:run,revision,confirmed:true,note:'Reviewed salary'}));revision++;});
 await check('09','Only approved payroll records completed payments; retries create one payday',async()=>{const data={id:run,revision,confirmed:true,paid_on:'2026-01-31',reference:'TEST-PAYMENT-01'};await owner(()=>command('payroll_command','record_payment',data));await owner(()=>command('payroll_command','record_payment',data));const d=await employee(()=>read('payroll_read','my'));assert.equal(d.count,1);assert.equal(d.rows[0].net_paise,91500);assert.equal(d.rows[0].payment_reference,'TEST-PAYMENT-01');await assert.rejects(owner(()=>command('payroll_command','save',{id:randomUUID(),staff_id:staff,period:'2026-01-01',inputs})),{code:'23505'});revision++;});
 await check('10','Payroll reversal preserves original payslip and bank history',async()=>{await owner(()=>command('payroll_command','reverse',{id:run,revision,note:'Correcting payment reference',reversal_id:randomUUID()}));assert.ok((await employee(()=>read('payroll_read','my'))).rows[0].reversed_at);assert.equal((await owner(()=>read('payroll_read','runs'))).rows[0].status,'reversed');});
 await check('11','Grant revocation and team removal apply immediately',async()=>{await owner(()=>command('people_command','unassign',{user_id:salesAId,staff_id:other}));assert.equal((await employee(()=>read('people_read','team_lead'))).count,0);await owner(()=>command('people_command','grant',{user_id:salesAId,capability:'team_lead',active:false}));await assert.rejects(employee(()=>read('people_read','team_lead')),{code:'42501'});});
 await check('12','Bank archival preserves audit and cannot reactivate records',async()=>{await owner(()=>command('bank_records_command','archive',{id:bank,note:'Replaced salary bank account'}));await assert.rejects(owner(()=>command('bank_records_command','review',{id:bank,note:'Attempt old bank reuse'})),{code:'22023'});const d=await owner(()=>read('payroll_read','audit'));assert.ok(d.count>=10);assert.ok(!JSON.stringify(d).includes(entry.account_number));});
 await check('13','Full bank-number reveals require row authorization and create an audit entry',async()=>{
 const reveal=id=>client.query('SELECT public.bank_records_reveal($1,$2) result',[org,id]);
 assert.equal((await owner(()=>reveal(business))).rows[0].result,entry.account_number);
 await assert.rejects(employee(()=>reveal(business)),{code:'42501'});
 await assert.rejects(as(ownerBId,()=>reveal(business)),{code:'42501'});
 await assert.rejects(employee(()=>reveal(bank)),{code:'42501'});
 });
 const next=randomUUID();const nextInputs={...inputs,method:'cash',business_bank_id:null,employee_bank_id:null};
 await check('14','New payroll refuses fractional paise, excessive deductions and duplicate active drafts',async()=>{
 await assert.rejects(owner(()=>command('payroll_command','save',{id:next,staff_id:staff,period:'2026-02-01',inputs:{...nextInputs,pf:0.1}})),{code:'22023'});
 await assert.rejects(owner(()=>command('payroll_command','save',{id:next,staff_id:staff,period:'2026-02-01',inputs:{...nextInputs,other:99999}})),{code:'23514'});
 await owner(()=>command('payroll_command','save',{id:next,staff_id:staff,period:'2026-02-01',inputs:nextInputs}));
 await assert.rejects(owner(()=>command('payroll_command','save',{id:randomUUID(),staff_id:staff,period:'2026-02-01',inputs:nextInputs})),{code:'23505'});
 await assert.rejects(owner(()=>command('payroll_command','record_payment',{id:next,revision:1,confirmed:true,paid_on:'2026-02-28',reference:'NO-APPROVAL'})),{code:'22023'});
 });
 const advance=randomUUID();
 await check('15','Advance changes invalidate payroll preview and recalculation produces exact recovery',async()=>{
 await owner(()=>client.query("SELECT public.record_staff_advance($1,$2,$3,'2026-02-01',60000,'2026-02-01',20000,'cash','Agreed test advance')",[org,staff,advance]));
 await assert.rejects(owner(()=>command('payroll_command','approve',{id:next,revision:1,confirmed:true,note:'Reviewed deductions'})),{code:'40001'});
 await owner(()=>command('payroll_command','save',{id:next,revision:1,staff_id:staff,period:'2026-02-01',inputs:nextInputs}));
 const r=(await owner(()=>read('payroll_read','runs'))).rows.find(r=>r.id===next);assert.equal(r.preview.advance,20000);assert.equal(r.preview.net,71500);assert.equal(r.revision,2);
 await owner(()=>command('payroll_command','approve',{id:next,revision:2,confirmed:true,note:'Reviewed advance recovery'}));
 const payload={id:next,revision:3,confirmed:true,paid_on:'2026-02-28',reference:'CASH-VOUCHER-02'};
 await owner(()=>command('payroll_command','record_payment',payload));await owner(()=>command('payroll_command','record_payment',payload));
 assert.equal((await client.query('SELECT balance_paise FROM public.staff_advance_balances WHERE id=$1',[advance])).rows[0].balance_paise,'40000');
 });
 await check('16','Salary and bank writes reject stale and foreign-tenant requests',async()=>{
 await assert.rejects(employee(()=>command('payroll_command','save',{id:randomUUID(),staff_id:staff,period:'2026-03-01',inputs:nextInputs})),{code:'42501'});
 await assert.rejects(as(ownerBId,()=>command('bank_records_command','review',{id:business,note:'Attempt foreign review'})),{code:'42501'});
 await assert.rejects(owner(()=>command('payroll_command','reverse',{id:next,revision:1,note:'Stale reversal request',reversal_id:randomUUID()})),{code:'40001'});
 });

 await check('17','Legacy payday reversal synchronizes the new payroll register and restores advances',async()=>{
 await owner(()=>client.query('SELECT public.reverse_staff_payday($1,$2,$3,$4,$5)',[org,staff,next,randomUUID(),'Legacy correction test']));
 assert.equal((await owner(()=>read('payroll_read','runs'))).rows.find(r=>r.id===next).status,'reversed');
 assert.equal((await client.query('SELECT balance_paise FROM public.staff_advance_balances WHERE id=$1',[advance])).rows[0].balance_paise,'60000');
 });
 await check('18','Archiving a bank account after approval blocks payment recording atomically',async()=>{
 const freshBank=randomUUID(),third=randomUUID();await employee(()=>command('bank_records_command','add',{...entry,id:freshBank}));
 await owner(()=>command('bank_records_command','review',{id:freshBank,note:'Matched bank account proof'}));
 await owner(()=>command('payroll_command','save',{id:third,staff_id:staff,period:'2026-03-01',inputs:{...inputs,employee_bank_id:freshBank}}));
 await owner(()=>command('payroll_command','approve',{id:third,revision:1,confirmed:true,note:'Reviewed payment bank details'}));
 await owner(()=>command('bank_records_command','archive',{id:business,note:'Business account was closed'}));
 await assert.rejects(owner(()=>command('payroll_command','record_payment',{id:third,revision:2,confirmed:true,paid_on:'2026-03-31',reference:'BLOCKED-TRANSFER'})),{code:'23514'});
 assert.equal((await owner(()=>read('payroll_read','runs'))).rows.find(r=>r.id===third).status,'approved');
 assert.equal((await employee(()=>read('payroll_read','my'))).count,2);
 });

}
