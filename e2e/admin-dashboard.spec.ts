import {test,expect,Page} from '@playwright/test';
const user='11111111-1111-4111-8111-111111111111';
const overview={clients:12,active:8,open_reports:3,urgent_reports:1,overdue_reports:2,due_renewals:2,months:['06','07','08','09','10','11'].map((month,i)=>({month:'2026-'+month,purchases:i+1,revenue:(i+1)*2499})),products:[{product:'professional',purchases:14,revenue:34986},{product:'starter',purchases:7,revenue:6993}],report_areas:[{area:'billing',reports:3}],recent_reports:[{id:'ticket-1',subject:'Fixture billing review',area:'billing',source:'erp',priority:'urgent',created_at:'2026-11-29T12:00:00Z'}],updated_at:'2026-11-29T12:00:00Z'};
const operations={observed_at:'2026-11-29T12:00:00Z',pending_declarations:2,trial_workspaces:3,active_members:28,student_records:820,staff_records:48,stock_movements:3456,issued_invoices:950,owner_seats:1,tables_without_rls:0,industries:[{product:'school',workspaces:2},{product:'ice-cream-stalls',workspaces:8}],queue:[{id:'22222222-2222-4222-8222-222222222222',name:'Fixture school',category:'school',reason:'Declaration review',ends_at:null}],events:[{id:'1',action:'set_subscription',entity_id:'22222222-2222-4222-8222-222222222222',created_at:'2026-11-29T12:00:00Z',actor_seat:1,workspace:'Fixture school'}]};
async function prepare(page:Page,options:{blocked?:boolean;failed?:boolean;age?:number}={}){
 const now=Math.floor(Date.now()/1000);const token=[{alg:'HS256',typ:'JWT'},{sub:user,role:'authenticated',aud:'authenticated',exp:now+3600,iat:now,aal:'aal2',amr:[{method:'password',timestamp:now-(options.age??0)},{method:'totp',timestamp:now-(options.age??0)}]},'synthetic-signature'].map((item,i)=>i===2?String(item):Buffer.from(JSON.stringify(item)).toString('base64url')).join('.');
 await page.addInitScript(({token,user,now})=>localStorage.setItem('atlas-owner-auth',JSON.stringify({access_token:token,refresh_token:'synthetic-refresh',expires_at:now+3600,expires_in:3600,token_type:'bearer',user:{id:user,email:'owner@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},factors:[]}})),{token,user,now});
 await page.route('**/auth/v1/**',route=>route.fulfill({json:{id:user,email:'owner@example.test',aud:'authenticated',role:'authenticated',factors:[{id:'factor',factor_type:'totp',status:'verified'}]}}));
 await page.route('**/rest/v1/rpc/**',async route=>{
  const name=new URL(route.request().url()).pathname.split('/').at(-1);
  if(name==='owner_console_gate')return route.fulfill({json:!options.blocked});
  if(name==='owner_operations')return options.failed?route.fulfill({status:503,json:{message:'Synthetic failure'}}):route.fulfill({json:operations});
  if(name==='owner_console_request'){
   const body=route.request().postDataJSON();if(body.p_action==='overview')return route.fulfill({json:overview});
   if(body.p_action==='clients')return route.fulfill({json:[{id:'22222222-2222-4222-8222-222222222222',name:'Fixture school',eligibility_status:'approved',business_category:'school',plan_tier:'professional',subscription_status:'active',last_activity:'2026-11-29',open_reports:1}]});
   return route.fulfill({json:[]});
  }
  return route.fulfill({status:403,json:{message:'No fixture endpoint'}});
 });
}
test('owner command center, queue, search, industry coverage and activity work on desktop and mobile',async({page})=>{
 await prepare(page);await page.goto('/owner/');await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();await expect(page.getByRole('region',{name:'Action queue'})).toBeVisible();
 await page.screenshot({path:process.env.ADMIN_SCREENSHOT_DIR?process.env.ADMIN_SCREENSHOT_DIR+'/overview.png':'test-results/owner-overview.png',fullPage:true});
 await page.getByRole('button',{name:'Review Fixture school',exact:true}).click();await expect(page.getByLabel('Workspace name')).toHaveValue('Fixture school');
 await page.getByRole('button',{name:'Industry operations',exact:true}).click();await expect(page.getByRole('heading',{name:'Industry coverage'})).toBeVisible();await expect(page.locator('.owner-industry-grid article')).toHaveCount(20);await expect(page.getByRole('heading',{name:'School Management',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Atlas People — Company Portal',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Security & activity',exact:true}).click();await expect(page.getByRole('region',{name:'Owner activity'})).toContainText('Fixture school');await expect(page.getByText('Provider status & uptime')).toBeVisible();
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Industry operations',exact:true}).click();await expect(page.locator('.owner-industry-grid article')).toHaveCount(20);expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 await page.screenshot({path:process.env.ADMIN_SCREENSHOT_DIR?process.env.ADMIN_SCREENSHOT_DIR+'/mobile.png':'test-results/owner-mobile.png',fullPage:true});
});
test('owner seat denial never exposes the new management panels',async({page})=>{await prepare(page,{blocked:true});await page.goto('/owner/');await expect(page.getByText('This account is not authorized for the owner console.')).toBeVisible();await expect(page.getByRole('navigation',{name:'Owner sections'})).toHaveCount(0);});
test('an unavailable operational snapshot displays a failure instead of invented zeros',async({page})=>{await prepare(page,{failed:true});await page.goto('/owner/');await page.getByRole('button',{name:'Industry operations',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Operational snapshot unavailable');await expect(page.locator('.owner-industry-grid')).toHaveCount(0);});

test('a refreshed session signs out at the original daily boundary',async({page})=>{
 test.setTimeout(60000);
 await page.clock.install({time:new Date()});
 await prepare(page,{age:24*60*60-60});
 await page.goto('/owner/');
 await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
 await page.clock.runFor(70000);
 await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
 await expect(page.getByRole('navigation',{name:'Owner sections'})).toHaveCount(0);
});

test('private enquiry pipeline saves follow-ups without activating products', async ({ page }) => {
 await prepare(page);
 const row={id:'44444444-4444-4444-8444-444444444444',product:'company',plan:'people-quote',billing:'yearly',kind:'quote',note:'Fictional company requires HR.',status:'new',owner_note:'',follow_up:null,created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z',email:'customer@example.test',display_name:'Fictional customer',company_name:'Example Ltd',activity:[]};
 const updates:Record<string,unknown>[]=[];
 await page.route('**/rest/v1/rpc/atlas_enquiry_pipeline',async route=>{
  const body=route.request().postDataJSON();
  if(body.p_action==='list')return route.fulfill({json:[row]});
  updates.push(body.p_data);row.status=body.p_data.status;row.updated_at='2026-12-01T00:01:00Z';return route.fulfill({json:{saved:true}});
 });
 await page.goto('/owner/');await page.getByRole('button',{name:'Sales enquiries',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Customer enquiries'})).toBeVisible();
 await expect(page.getByText('Separate Atlas People quotation and company subscription required.')).toBeVisible();
 await page.getByLabel('Stage for '+row.id).selectOption('quoted');
 await page.getByLabel('Private follow-up note').fill('Review company team sizes.');
 await page.getByRole('button',{name:'Save follow-up',exact:true}).click();
 await expect.poll(()=>updates.length).toBe(1);expect(updates[0]).toMatchObject({status:'quoted',owner_note:'Review company team sizes.'});
 await expect(page.getByLabel('Stage for '+row.id)).toHaveValue('quoted');
});
