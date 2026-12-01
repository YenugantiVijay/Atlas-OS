import assert from 'node:assert/strict';
import { createProductFixture } from './product-test-fixture.mjs';
import { randomUUID } from 'node:crypto';

export async function runAccountAcceptance({ client, withRoleContext, recordTest, orgAId, ownerAId }) {
  const [alice, bob, unverified] = Array.from({ length: 3 }, () => randomUUID());
  await client.query("INSERT INTO auth.users(id,email) SELECT id,id::text||'@example.test' FROM unnest($1::uuid[]) id", [[alice, bob, unverified]]);
  await client.query('UPDATE auth.users SET email_confirmed_at=NULL WHERE id=$1', [unverified]);
  const asUser = (userId, fn, extra = {}) => withRoleContext(client, { userId, ...extra }, fn);
  const account = async (action, data = {}) => (await client.query('SELECT public.atlas_account_request($1,$2) data', [action, JSON.stringify(data)])).rows[0].data;
  const pipeline = async (action, data = {}) => (await client.query('SELECT public.atlas_enquiry_pipeline($1,$2) data', [action, JSON.stringify(data)])).rows[0].data;
  const check = async (id, name, fn) => { try { await fn(); recordTest(id, name, true); } catch (error) { recordTest(id, name, false, null, error); } };
  const enquiry = { id: randomUUID(), product: 'company', plan: 'people-quote', billing: 'yearly', kind: 'quote', note: 'Fictional company requires HR and employee portals.' };
  await check('ACCOUNT-01', 'Website account accepts AAL1 with verified email and a current daily session', async () => {
    await assert.rejects(asUser(null, () => account('overview'), { role: 'anon' }), { code: '42501' });
    await asUser(alice, () => account('overview'), { aal: 'aal1' });
    await assert.rejects(asUser(unverified, () => account('overview')), { code: '42501' });
    await asUser(alice, () => account('overview'));
    await client.query("UPDATE auth.sessions SET created_at=now()-interval '25 hours' WHERE id=$1", [alice]);
    await assert.rejects(asUser(alice, () => account('overview')), { code: '42501' });
    await client.query('UPDATE auth.sessions SET created_at=now() WHERE id=$1', [alice]);
  });
  await check('ACCOUNT-09', 'Website hook exception is exact; product APIs and revoked sessions stay protected', async () => {
    const hook = () => client.query('SELECT public.require_workspace_aal2()');
    for (const route of ['/rpc/atlas_account_request/','/rpc/atlas_enquiry_pipeline','/organizations','/rpc/create_invoice_atomic','']) {
      await client.query("SELECT set_config('request.path',$1,false)",[route]);
      await assert.rejects(asUser(alice, hook, { aal:'aal1' }), {code:'42501'});
    }
    await client.query("SELECT set_config('request.path','/rpc/atlas_account_request',false)");
    await asUser(alice, hook, {aal:'aal1'});
    await assert.rejects(asUser(unverified, hook, {aal:'aal1'}), {code:'42501'});
    await client.query("UPDATE auth.sessions SET not_after=now()-interval '1 minute' WHERE id=$1",[alice]);
    await assert.rejects(asUser(alice, () => account('overview'), {aal:'aal1'}), {code:'42501'});
    await client.query('UPDATE auth.sessions SET not_after=NULL WHERE id=$1',[alice]);
    await asUser(alice, async () => {
      await client.query("SELECT set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:alice,role:'authenticated',aal:'aal1',session_id:bob})]);
      await assert.rejects(account('overview'),{code:'42501'});
    }, {aal:'aal1'});
    await client.query("SELECT set_config('request.path','',false)");
  });
  await check('ACCOUNT-02', 'Profile fields cannot assign roles, subscriptions or another identity', async () => {
    await asUser(alice, () => account('profile', { display_name: 'Alice', company_name: 'Fictional Ltd', activity_consent: false }));
    await assert.rejects(asUser(alice, () => account('profile', { display_name: 'Alice', activity_consent: false, user_id: bob, role: 'owner' })), { code: '22023' });
    await assert.rejects(asUser(alice, () => client.query('SELECT * FROM atlas_private.customer_profiles')), { code: '42501' });
    assert.equal((await asUser(bob, () => account('overview'))).profile.display_name, '');
  });
  await check('ACCOUNT-03', 'People enquiries are separate, idempotent and never provision paid access', async () => {
    const before = (await client.query('SELECT count(*) FROM public.organization_subscriptions')).rows[0].count;
    await asUser(alice, () => account('enquiry', enquiry));
    await asUser(alice, () => account('enquiry', enquiry));
    const overview = await asUser(alice, () => account('overview'));
    assert.equal(overview.enquiries.length, 1); assert.equal(overview.workspaces.length, 0);
    assert.equal((await asUser(bob, () => account('overview'))).enquiries.length, 0);
    assert.equal((await client.query('SELECT count(*) FROM public.organization_subscriptions')).rows[0].count, before);
    await assert.rejects(asUser(alice, () => account('enquiry', { ...enquiry, id: randomUUID(), plan: 'starter' })), { code: '23514' });
    await assert.rejects(asUser(alice, () => account('enquiry', { ...enquiry, id: randomUUID(), product: 'electrical' })), { code: '23514' });
    await assert.rejects(asUser(alice, () => account('enquiry', { ...enquiry, id: randomUUID(), status: 'active' })), { code: '22023' });
  });
  await check('ACCOUNT-04', 'Activity requires opt-in and opt-out deletes it; unknown sensitive fields rejected', async () => {
    const event = { product: 'company', event: 'product_view' };
    await asUser(alice, () => account('activity', event));
    const count = async () => Number((await client.query('SELECT count(*) FROM atlas_private.customer_activity WHERE user_id=$1', [alice])).rows[0].count);
    assert.equal(await count(), 0);
    await asUser(alice, () => account('profile', { display_name: 'Alice', activity_consent: true }));
    await asUser(alice, () => account('activity', event)); assert.equal(await count(), 1);
    await assert.rejects(asUser(alice, () => account('activity', { ...event, invoice: 'private' })), { code: '22023' });
    await asUser(alice, () => account('profile', { display_name: 'Alice', activity_consent: false })); assert.equal(await count(), 0);
  });
  await check('ACCOUNT-05', 'Sales queue is private-owner-only with conflict protection and no activation stages', async () => {
    await assert.rejects(asUser(alice, () => pipeline('list')), { code: '42501' });
    const owner = (await client.query('SELECT user_id FROM atlas_private.owner_console_accounts ORDER BY slot LIMIT 1')).rows[0]?.user_id;
    assert.ok(owner, 'Owner fixture required');
    const rows = await asUser(owner, () => pipeline('list'));
    const row = rows.find(item => item.id === enquiry.id); assert.ok(row); assert.equal(row.email, `${alice}@example.test`);
    assert.equal(row.owner_note, '');
    const update = { id: row.id, updated_at: row.updated_at, status: 'quoted', owner_note: 'Review company scope', follow_up: '2026-12-10' };
    await asUser(owner, () => pipeline('update', update));
    await assert.rejects(asUser(owner, () => pipeline('update', update)), { code: '40001' });
    const fresh = (await asUser(owner, () => pipeline('list'))).find(item => item.id === row.id);
    await assert.rejects(asUser(owner, () => pipeline('update', { ...update, updated_at: fresh.updated_at, status: 'purchased' })), { code: '23514' });
    const own = (await asUser(alice, () => account('overview'))).enquiries[0]; assert.equal(own.status, 'quoted'); assert.ok(!('owner_note' in own));
  });
  await check('ACCOUNT-06', 'Daily enquiry limit is enforced and account identity is server-derived', async () => {
    for (let i = 0; i < 9; i++) await asUser(alice, () => account('enquiry', { ...enquiry, id: randomUUID() }));
    await assert.rejects(asUser(alice, () => account('enquiry', { ...enquiry, id: randomUUID() })), { code: '54000' });
    await assert.rejects(asUser(bob, () => account('enquiry', { ...enquiry, id: randomUUID(), user_id: alice })), { code: '22023' });
  });
  await check('ACCOUNT-07', 'Support reports are authored by the verified customer and private owner updates stay separate', async () => {
    const request = { id: randomUUID(), subject: 'Account access help', body: 'Please help review my fictional company quotation.' };
    await asUser(alice, () => account('support', request));
    await asUser(alice, () => account('support', request));
    const mine = await asUser(alice, () => account('overview'));
    assert.equal(mine.reports.length, 1); assert.equal(mine.reports[0].subject, request.subject);
    assert.equal((await asUser(bob, () => account('overview'))).reports.length, 0);
    await assert.rejects(asUser(bob, () => account('support', { ...request, id: randomUUID(), author_id: alice })), { code: '22023' });
    const stored = (await client.query('SELECT author_id,contact_email,organization_id,area FROM atlas_private.client_support_tickets WHERE id=$1', [request.id])).rows[0];
    assert.equal(stored.author_id, alice); assert.equal(stored.contact_email, `${alice}@example.test`); assert.equal(stored.organization_id, null); assert.equal(stored.area, 'account');
  });
  await check('ACCOUNT-08', 'One identity lists separately bound company and ERP workspaces with server-derived portals', async () => {
    const companyOrg = await createProductFixture(client, orgAId, 'company_workforce');
    const own = await asUser(ownerAId, () => account('overview'));
    const company = own.workspaces.find(item => item.id === companyOrg);
    assert.ok(company); assert.equal(company.product, 'company'); assert.ok(company.portals.includes('owner'));
    assert.ok(own.workspaces.some(item => item.id === orgAId && item.product !== 'company'));
    assert.ok(!(await asUser(bob, () => account('overview'))).workspaces.some(item => item.id === companyOrg));
  });

}
