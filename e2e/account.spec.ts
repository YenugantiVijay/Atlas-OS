import { test, expect, type Page } from '@playwright/test';

const user = '11111111-1111-4111-8111-111111111111';
const company = '22222222-2222-4222-8222-222222222222';
async function prepare(page: Page, options: { age?: number; aal?: string; out?: boolean; fail?: boolean } = {}) {
  const calls: { p_action: string; p_data: Record<string, unknown> }[] = [];
  let profile = { display_name: 'Fictional customer', company_name: 'Example Ltd', activity_consent: false };
  const enquiries: Record<string, unknown>[] = [];
  const reports: Record<string, unknown>[] = [];
  const now = Math.floor(Date.now() / 1000);
  const token = [Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: user, role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now, aal: options.aal || 'aal2', amr: [{ method: 'password', timestamp: now - (options.age || 0) }, { method: 'totp', timestamp: now - (options.age || 0) }] })).toString('base64url'), 'synthetic-signature'].join('.');
  if (!options.out) await page.addInitScript(({ token, user, now }) => localStorage.setItem('atlas-account-auth', JSON.stringify({ access_token: token, refresh_token: 'synthetic-refresh', expires_at: now + 3600, expires_in: 3600, token_type: 'bearer', user: { id: user, email: 'customer@example.test', email_confirmed_at: '2026-01-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: {}, factors: [] } })), { token, user, now });
  await page.route('https://atlas-people-tests.invalid/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': request.headers()['access-control-request-headers'] || '*', 'access-control-allow-methods': 'POST, GET, DELETE, OPTIONS' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path.startsWith('/auth/v1/')) return route.fulfill({ headers, json: { id: user, email: 'customer@example.test', email_confirmed_at: '2026-01-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', factors: [{ id: 'factor', factor_type: 'totp', status: 'verified' }] } });
    if (path !== '/rest/v1/rpc/atlas_account_request') return route.fulfill({ headers, status: 403, json: { message: 'Unexpected fixture endpoint' } });
    const body = request.postDataJSON(); calls.push(body);
    if (options.fail) return route.fulfill({ headers, status: 503, json: { message: 'Synthetic outage' } });
    if (body.p_action === 'overview') return route.fulfill({ headers, json: { profile, reports, workspaces: [{ id: company, name: 'Fictional company', product: 'company', role: 'owner', portals: ['owner', 'workspace', 'hr'], status: 'active', plan_tier: 'professional', trial_ends_at: null, current_period_ends_at: '2027-01-01T00:00:00Z' }, { id: '33333333-3333-4333-8333-333333333333', name: 'Fictional electrical business', product: 'electrical', role: 'owner', portals: ['owner'], status: 'trialing', plan_tier: 'starter', trial_ends_at: '2026-12-07T00:00:00Z', current_period_ends_at: null }], enquiries } });
    if (body.p_action === 'profile') profile = body.p_data;
    if (body.p_action === 'support') reports.push({ ...body.p_data, status: 'open', client_update: null, created_at: '2026-12-01T00:00:00Z' });
    if (body.p_action === 'enquiry') enquiries.push({ ...body.p_data, status: 'new', created_at: '2026-12-01T00:00:00Z' });
    return route.fulfill({ headers, json: { saved: true } });
  });
  return calls;
}
for (const width of [390, 1440]) test(`My Atlas saves separate People enquiries and fits ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const calls = await prepare(page);
  await page.goto('/account/?product=company&plan=professional&billing=yearly');
  await expect(page.getByRole('heading', { name: 'Hello, Fictional customer' })).toBeVisible();
  await expect(page.getByLabel('Product', { exact: true })).toHaveValue('company');
  await expect(page.getByLabel('Edition', { exact: true })).toHaveValue('people-quote');
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Fictional company', exact: true }) });
  await expect(card.getByRole('link', { name: 'owner portal' })).toHaveAttribute('href', new RegExp(`https://people.example.test/\\?tool=company&org=${company}&portal=owner#/people`));
  await page.getByLabel('Your requirements').fill('Fictional HR and payroll enquiry.');
  await page.getByRole('button', { name: 'Save enquiry', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Enquiry saved');
  const saved = calls.find(call => call.p_action === 'enquiry');
  expect(saved?.p_data).toMatchObject({ product: 'company', plan: 'people-quote', billing: 'yearly', kind: 'quote' });
  expect(calls.some(call => /subscription|purchase|payment/.test(call.p_action))).toBe(false);
  await expect(page.getByRole('heading', { name: 'Your recent enquiries' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(errors).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath(`account-${width}.png`), fullPage: true });
});
test('activity is off until saved consent and withdrawal stops further events', async ({ page }) => {
  const calls = await prepare(page); await page.goto('/account/');
  await page.getByLabel('Product', { exact: true }).selectOption('grocery');
  expect(calls.some(call => call.p_action === 'activity')).toBe(false);
  await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('status')).toContainText('Profile saved');
  await page.getByLabel('Product', { exact: true }).selectOption('pharmacy');
  await expect.poll(() => calls.filter(call => call.p_action === 'activity').length).toBe(1);
  await page.getByRole('checkbox').uncheck(); await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('status')).toContainText('Profile saved');
  await page.getByLabel('Product', { exact: true }).selectOption('company');
  expect(calls.filter(call => call.p_action === 'activity')).toHaveLength(1);
});
test('failed data loads do not invent workspaces', async ({ page }) => {
  await prepare(page, { fail: true }); await page.goto('/account/');
  await expect(page.getByRole('alert')).toContainText('could not be loaded');
  await expect(page.getByRole('heading', { name: 'Fictional company' })).toHaveCount(0);
});
test('password-manager fields and MFA gate never expose customer data before verification', async ({ page }) => {
  await prepare(page, { out: true }); await page.goto('/account/');
  await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('autocomplete', 'username');
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('autocomplete', 'current-password');
  await page.getByRole('button', { name: 'Create an account', exact: true }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('minlength', '12');
  await expect(page.getByRole('heading', { name: 'Your workspaces' })).toHaveCount(0);
});
test('24 hour expiry signs out despite a refreshed access token', async ({ page }) => {
  await page.clock.install({ time: new Date() });
  await prepare(page, { age: 24 * 60 * 60 - 30 }); await page.goto('/account/');
  await expect(page.getByRole('heading', { name: 'Your workspaces' })).toBeVisible();
  await page.clock.runFor(40000);
  await expect(page.getByRole('heading', { name: 'Welcome to My Atlas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your workspaces' })).toHaveCount(0);
});

test('registration keeps safe plan intent and uses a PKCE challenge without provisioning', async ({ page }) => {
 await prepare(page,{out:true});
 let requestBody:Record<string,unknown>|undefined;
 let redirect='';
 await page.route('https://atlas-people-tests.invalid/auth/v1/signup**',async route=>{requestBody=route.request().postDataJSON();redirect=new URL(route.request().url()).searchParams.get('redirect_to')||'';return route.fulfill({json:{user:{id:user,email:'customer@example.test',identities:[]},session:null}});});
 await page.goto('/account/?product=company&plan=professional&billing=yearly&role=owner');
 await page.getByRole('button',{name:'Create an account',exact:true}).click();
 await page.getByLabel('Email',{exact:true}).fill('customer@example.test');
 await page.getByLabel('Username',{exact:true}).fill('Fictional customer');
 await page.getByLabel('Password',{exact:true}).fill('Fictional account passphrase 123!');
 await page.getByLabel('Confirm password',{exact:true}).fill('Fictional account passphrase 123!');
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect.poll(()=>requestBody?.code_challenge).toBeTruthy();
 expect(requestBody?.code_challenge_method).toBe('s256');
 const url=new URL(redirect);expect(url.pathname).toBe('/account/');expect(url.searchParams.get('plan')).toBe('people-quote');expect(url.searchParams.get('billing')).toBe('yearly');expect(url.searchParams.has('role')).toBe(false);
 await expect(page.getByRole('status')).toContainText('verification email');
});
test('an email-verified AAL1 website account opens without authenticator setup', async ({ page }) => {
 const calls=await prepare(page,{aal:'aal1'});await page.goto('/account/');
 await expect(page.getByRole('heading',{name:'Your workspaces'})).toBeVisible();
 expect(calls.some(call=>call.p_action==='overview')).toBe(true);await expect(page.getByRole('heading',{name:'Secure your Atlas Account'})).toHaveCount(0);
});

test('account support saves to the private inbox and only displays published customer fields', async ({ page }) => {
 const calls=await prepare(page);await page.goto('/account/');
 await page.getByText('Send an account support request',{exact:true}).click();
 await page.getByLabel('Subject',{exact:true}).fill('Fictional account question');
 await page.getByLabel('How can we help?',{exact:true}).fill('Please help with my fictional company quotation.');
 await page.getByRole('button',{name:'Save support request',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Support request saved');
 await expect(page.getByRole('heading',{name:'Fictional account question'})).toBeVisible();
 const request=calls.find(call=>call.p_action==='support');expect(request?.p_data).toMatchObject({subject:'Fictional account question'});expect(request?.p_data).not.toHaveProperty('author_id');
});
test('session rechecks preserve an unsent enquiry draft for the same identity', async ({ page }) => {
 await prepare(page);await page.goto('/account/');
 await page.getByLabel('Your requirements').fill('Keep this unsent fictional draft.');
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.getByRole('heading',{name:'Hello, Fictional customer'})).toBeVisible();
 await expect(page.getByLabel('Your requirements')).toHaveValue('Keep this unsent fictional draft.');
});

test('signup validates confirmation and verifies the email code on the same page', async ({ page }) => {
 await prepare(page,{out:true});
 let signupCount=0; let verification:Record<string,unknown>|undefined;
 await page.route('https://atlas-people-tests.invalid/auth/v1/signup**',async route=>{signupCount++;expect(route.request().postDataJSON().data).toEqual({display_name:'Fictional customer'});return route.fulfill({json:{user:{id:user,email:'customer@example.test'},session:null}});});
 await page.route('https://atlas-people-tests.invalid/auth/v1/verify**',async route=>{verification=route.request().postDataJSON();return route.fulfill({status:403,json:{code:'otp_expired',msg:'Expired synthetic code'}});});
 await page.goto('/account/');await page.getByRole('button',{name:'Create an account',exact:true}).click();
 await page.getByLabel('Email',{exact:true}).fill('customer@example.test');
 await page.getByLabel('Username',{exact:true}).fill('Fictional customer');
 await page.getByLabel('Password',{exact:true}).fill('Fictional passphrase 123!');
 await page.getByLabel('Confirm password',{exact:true}).fill('Different passphrase 123!');
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Passwords do not match');expect(signupCount).toBe(0);
 await page.getByLabel('Confirm password',{exact:true}).fill('Fictional passphrase 123!');
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Check your email',exact:true})).toBeVisible();
 await expect(page.getByLabel('Password',{exact:true})).toHaveCount(0);
 await expect(page.getByLabel('Email code',{exact:true})).toBeFocused();
 await expect(page.getByRole('button',{name:/Resend code in/})).toBeDisabled();
 await page.getByLabel('Email code',{exact:true}).fill('123456');
 await page.getByRole('button',{name:'Verify code',exact:true}).click();
 await expect.poll(()=>verification).toMatchObject({email:'customer@example.test',token:'123456',type:'signup'});
 await expect(page.getByRole('alert')).toContainText('invalid or has expired');
 await expect(page.getByRole('heading',{name:'Your workspaces'})).toHaveCount(0);
});

test('SMTP failure stays on account details and never claims an email was sent', async ({ page }) => {
 await prepare(page,{out:true});
 await page.route('https://atlas-people-tests.invalid/auth/v1/signup**',route=>route.fulfill({status:500,json:{code:'unexpected_failure',msg:'Synthetic mail failure'}}));
 await page.goto('/account/');await page.getByRole('button',{name:'Create an account',exact:true}).click();
 await page.getByLabel('Email',{exact:true}).fill('customer@example.test');await page.getByLabel('Username',{exact:true}).fill('Fictional customer');
 await page.getByLabel('Password',{exact:true}).fill('Fictional passphrase 123!');await page.getByLabel('Confirm password',{exact:true}).fill('Fictional passphrase 123!');
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('couldn’t send your email');await expect(page.getByLabel('Email code',{exact:true})).toHaveCount(0);
});

test('customer login is a contained mobile form with a working return to the website',async({page},testInfo)=>{
 await prepare(page,{out:true});await page.setViewportSize({width:390,height:844});await page.goto('/account/');
 await expect(page.getByRole('heading',{name:'Welcome to My Atlas'})).toBeVisible();
 await page.screenshot({path:testInfo.outputPath('account-entry-mobile.png'),fullPage:true});
 await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:testInfo.outputPath('account-entry-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});
 const back=page.getByRole('link',{name:'Back to website',exact:true});await expect(back).toHaveAttribute('href','https://atlas-os-8328y.web.app/');
 await expect(page.getByLabel('Email',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.route('https://atlas-os-8328y.web.app/',route=>route.fulfill({contentType:'text/html',body:'<h1>Atlas website</h1>'}));await back.click();await expect(page.getByRole('heading',{name:'Atlas website'})).toBeVisible();
});
