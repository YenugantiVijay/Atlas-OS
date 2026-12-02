import { useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { accountClient as client, accountRequest, type AccountOverview } from './account-client';
import { ACCOUNT_PLANS, accountIntent, productName, workspaceLaunch, type AccountPlan } from './account-model';
import { INDUSTRY_TOOLS, type IndustryToolId } from '@/lib/industry-tools';
import { useWorkspaceSession } from '@/features/auth/useWorkspaceSession';
import { newPasswordError } from '@/features/auth/access-policy';

export function AccountApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [access, setAccess] = useState<'loading' | 'out' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const identity = useRef<string | null>(null);
  const signOut = async () => { setAccess('out'); setSession(null); if (client) await client.auth.signOut({ scope: 'local' }); };
  useWorkspaceSession(session, signOut);
  useEffect(() => {
    if (!client) { setAccess('error'); return; }
    const auth = client.auth;
    let active = true, generation = 0;
    const check = async (next: Session | null) => {
      const version = ++generation;
      // Hide all customer data immediately while identity/assurance changes.
      if (identity.current !== (next?.user.id ?? null)) setAccess(next ? 'loading' : 'out');
      identity.current = next?.user.id ?? null; setSession(next);
      if (!next) { setAccess('out'); return; }
      try {
        const result = await auth.getUser(next.access_token);
        if (!active || version !== generation) return;
        setAccess(result.error || !result.data.user?.email_confirmed_at ? 'error' : 'ready');
      } catch { if (active && version === generation) setAccess('error'); }
    };
    const { data: { subscription } } = auth.onAuthStateChange((_event, next) => {
      const version = ++generation;
      window.setTimeout(() => { if (active && version === generation) void check(next); }, 0);
    });
    const recheck = async () => {
      const version = ++generation;
      try { const result = await auth.getSession(); if (active && version === generation) { if (result.error) setAccess('error'); else await check(result.data.session); } }
      catch { if (active && version === generation) setAccess('error'); }
    };
    void recheck();
    window.addEventListener('focus', recheck);
    return () => { active = false; generation++; subscription.unsubscribe(); window.removeEventListener('focus', recheck); };
  }, [retry]);
  return <div className="account-shell"><header className="account-header"><a href="https://atlas-os-8328y.web.app/" className="account-brand">ATLAS <span>OS</span></a><span>My Atlas</span>{session && <button onClick={() => void signOut()}>Sign out</button>}</header>
    {!client ? <main><h1>Account service unavailable</h1><p>This build needs its public Supabase configuration.</p></main>
      : access === 'out' ? <AccountLogin />
      : access === 'ready' && session ? <AccountDashboard key={session.user.id} email={session.user.email || ''} />
      : <main><h1>My Atlas</h1>{access === 'error' ? <><p role="alert">We couldn’t verify your session.</p><button onClick={() => setRetry(x => x + 1)}>Try again</button></> : <p role="status">Checking your account…</p>}</main>}
  </div>;
}

function AccountLogin() {
  const [mode, setMode] = useState<'signin' | 'signup' | 'code'>('signin');
  const [codeKind, setCodeKind] = useState<'signup' | 'email'>('email');
  const [email, setEmail] = useState(''), [username, setUsername] = useState('');
  const [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState(''), [code, setCode] = useState('');
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [error, setError] = useState('');
  const [resendAt, setResendAt] = useState(0), [now, setNow] = useState(Date.now());
  const locked = useRef(false);
  const codeInput = useRef<HTMLInputElement>(null);
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => { if (mode !== 'code') return; codeInput.current?.focus(); const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [mode]);
  const returnUrl = new URL('/account/', window.location.origin);
  Object.entries(accountIntent(window.location.search)).forEach(([key, value]) => returnUrl.searchParams.set(key, value));
  const clearPasswords = () => { setPassword(''); setConfirmation(''); };
  const run = async (task: () => Promise<void>) => {
    if (locked.current) return; locked.current = true; setBusy(true); setError(''); setNotice('');
    try { await task(); } catch (err) {
      const authError = err as { code?: string; status?: number };
      setError(authError.status === 429 || authError.code === 'over_email_send_rate_limit' ? 'Too many requests. Please wait a minute before trying again.'
        : authError.status && authError.status >= 500 ? 'We couldn’t send your email. Please try again later or contact Atlas support.'
        : mode === 'code' ? 'That code is invalid or has expired. Check the latest email or request a new code.'
        : 'Unable to continue. Check your details or try again later.');
    } finally { locked.current = false; setBusy(false); }
  };
  const showCode = (kind: 'signup' | 'email') => {
    clearPasswords(); setCode(''); setCodeKind(kind); setMode('code');
    setNow(Date.now()); setResendAt(Date.now() + 60000);
    setNotice('Check your inbox for the verification email. If your address is eligible, it contains a six-digit code. Check Spam too.');
  };
  return <main className="account-auth-layout"><aside className="account-welcome" aria-label="About your Atlas account"><div className="account-welcome-mark" aria-hidden="true">A<span>↗</span></div><p className="account-eyebrow">YOUR BUSINESS. CONNECTED.</p><h2>A clear starting point<br/>for your working day.</h2><p>One account to follow your enquiries and find the products your organization has assigned to you.</p><ul><li><span>01</span> Keep your plan enquiries together</li><li><span>02</span> Find your assigned workspaces</li><li><span>03</span> Get help from the Atlas team</li></ul><p className="account-welcome-note">ERP · School Management · Atlas People</p></aside><section className="account-auth account-auth-card"><a className="account-back" href="https://atlas-os-8328y.web.app/"><span aria-hidden="true">←</span> Back to website</a><p className="account-eyebrow">YOUR ATLAS ACCOUNT</p>
    <p className="account-muted">{mode === 'signup' ? 'Step 1 of 2 · Account details' : mode === 'code' ? 'Step 2 of 2 · Email verification' : 'Secure customer access'}</p>
    <h1>{mode === 'signup' ? 'Create your Atlas Account' : mode === 'code' ? 'Check your email' : 'Welcome to My Atlas'}</h1>
    <p>{mode === 'code' ? `Enter the six-digit code for ${email.trim()}. Codes expire after 10 minutes.` : 'Manage your enquiries and open your assigned products. Each product keeps its own subscription and permissions.'}</p>
    <form onSubmit={event => { event.preventDefault(); void run(async () => {
      if (!client) return;
      if (mode === 'code') {
        const result = await client.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: codeKind });
        if (result.error) throw result.error;
        setCode('');
      } else if (mode === 'signup') {
        const invalid = newPasswordError(password); if (invalid) { setError(invalid); return; }
        if (password !== confirmation) { setError('Passwords do not match. Re-enter the same password.'); return; }
        if (!username.trim()) { setError('Enter your username.'); return; }
        const result = await client.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: returnUrl.href, data: { display_name: username.trim() } } });
        if (result.error) throw result.error;
        showCode('signup');
      } else {
        const result = await client.auth.signInWithPassword({ email: email.trim(), password }); if (result.error) throw result.error; clearPasswords();
      }
    }); }}>
      {mode !== 'code' && <label>Email<input type="email" required autoComplete={mode === 'signup' ? 'email' : 'username'} value={email} onChange={e => setEmail(e.target.value)} disabled={busy} /></label>}
      {mode === 'signup' && <label>Username<input required aria-label="Username" autoComplete="nickname" maxLength={100} value={username} onChange={e => setUsername(e.target.value)} disabled={busy} /><small>This is your display name. Use your email to sign in.</small></label>}
      {mode === 'code' ? <div className="account-code-field"><label htmlFor="account-email-code">Email code</label><div className="account-code-boxes">
        <input id="account-email-code" ref={codeInput} aria-describedby="account-code-help" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} disabled={busy} />
        <div className="account-code-digits" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span key={index} className={index === Math.min(code.length, 5) ? 'is-current' : ''}>{code[index] || ''}</span>)}</div>
        </div><small id="account-code-help">Type or paste the six-digit code from your email.</small></div>
        : <label>Password<input required type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} minLength={mode === 'signup' ? 12 : undefined} disabled={busy} /></label>}
      {mode === 'signup' && <><label>Confirm password<input required type="password" autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} minLength={12} disabled={busy} /></label><p className="account-muted">Use at least 12 characters. Choose a unique passphrase.</p></>}
      <button className="account-primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'code' ? 'Verify code' : 'Sign in'}</button>
    </form>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <div className="account-auth-actions">{mode === 'code' ? <>
      <button disabled={busy || remaining > 0} onClick={() => void run(async () => {
        if (codeKind === 'signup') { const result = await client!.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: returnUrl.href } }); if (result.error) throw result.error; }
        else { const result = await client!.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: returnUrl.href } }); if (result.error) throw result.error; }
        showCode(codeKind);
      })}>{remaining > 0 ? `Resend code in ${remaining}s` : 'Resend code'}</button>
      <button disabled={busy} onClick={() => { setMode('signin'); setCode(''); setError(''); setNotice(''); }}>Back to sign in</button>
    </> : <>
      <button disabled={busy} onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(''); setNotice(''); clearPasswords(); }}>{mode === 'signup' ? 'Already have an account? Sign in' : 'Create an account'}</button>
      {mode === 'signin' && <button disabled={busy} onClick={() => void run(async () => {
        if (!email.trim()) { setError('Enter your email first.'); return; }
        const result = await client!.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: returnUrl.href } });
        if (result.error) throw result.error; showCode('email');
      })}>Use an email code</button>}
    </>}</div>
    <p className="account-muted">Email verification protects your website account. No authenticator setup is required here. Sessions end after 24 hours.</p>
  </section></main>;
}


function AccountDashboard({ email }: { email: string }) {
  const [data, setData] = useState<AccountOverview | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [intent, setIntent] = useState(() => accountIntent(window.location.search));
  const [subject, setSubject] = useState(''), [supportBody, setSupportBody] = useState('');
  const supportId = useRef(crypto.randomUUID());
  const [note, setNote] = useState(''), [kind, setKind] = useState('quote'), [busy, setBusy] = useState(false);
  const [name, setName] = useState(''), [company, setCompany] = useState(''), [consent, setConsent] = useState(false);
  const locked = useRef(false), enquiryId = useRef(crypto.randomUUID());
  const load = async () => { const result = await accountRequest<AccountOverview>('overview'); setData(result); setName(result.profile.display_name); setCompany(result.profile.company_name); setConsent(result.profile.activity_consent); };
  useEffect(() => { let active = true; void accountRequest<AccountOverview>('overview').then(result => { if (active) { setData(result); setName(result.profile.display_name); setCompany(result.profile.company_name); setConsent(result.profile.activity_consent); } }).catch(() => { if (active) setError('Account data could not be loaded. Refresh to retry.'); }); return () => { active = false; }; }, []);
  const save = async (task: () => Promise<void>) => { if (locked.current) return; locked.current = true; setBusy(true); setError(''); setNotice(''); try { await task(); await load(); } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save.'); } finally { locked.current = false; setBusy(false); } };
  const activity = (product: string, event: string) => { if (data?.profile.activity_consent) void accountRequest('activity', { product, event }).catch(() => {}); };
  return <main><div className="account-page-heading"><p className="account-eyebrow">Your customer account</p><h1>{data?.profile.display_name ? `Hello, ${data.profile.display_name}` : 'Your Atlas, in one place.'}</h1><p>Manage your enquiries and open the products assigned to you.</p><small>{email}</small></div>
    {error && <p role="alert" className="account-message">{error}</p>}{notice && <p role="status" className="account-message">{notice}</p>}
    {!data ? <p role="status">{error ? 'Please refresh to try again.' : 'Loading your account…'}</p> : <>
      <section aria-labelledby="workspaces-title"><div className="account-section-heading"><h2 id="workspaces-title">Your workspaces</h2><span>{data.workspaces.length} assigned</span></div><p className="account-muted">Each product has its own access and subscription. Signing into My Atlas does not activate a plan. Up to 100 assigned workspaces are shown.</p>
        <div className="account-grid">{data.workspaces.map(workspace => {
          const portalLinks = (workspace.portals || []).map(portal => ({ portal, url: workspaceLaunch(workspace.product, workspace.id, import.meta.env.VITE_ERP_APP_URL || window.location.origin, import.meta.env.VITE_PEOPLE_APP_URL || '', portal) })).filter(link => link.url);
          const periodEnd = workspace.status === 'trialing' ? workspace.trial_ends_at : workspace.current_period_ends_at;
          const periodLabel = periodEnd === 'infinity' ? 'Lifetime — no renewal' : periodEnd?.slice(0, 10) || 'Not set';
          return <article className="account-card" key={workspace.id}><p className="account-eyebrow">{workspace.product === 'company' ? 'Standalone company product' : workspace.product === 'school' ? 'School product' : 'ERP product'}</p><h3>{workspace.name}</h3><p>{productName(workspace.product)}</p><div className="account-tags"><span>{workspace.role.replace(/_/g, ' ')}</span><span>{workspace.status || 'Not provisioned'}</span></div><p className="account-muted">Edition: {workspace.product === 'company' ? 'People Orbit · separate company plan' : workspace.plan_tier || 'Awaiting review'}<br />{workspace.status === 'trialing' ? 'Trial ends' : 'Current period ends'}: {periodLabel}</p>{portalLinks.length ? <div className="account-portal-links">{portalLinks.map(link => <a key={link.portal} href={link.url!}>{link.portal === 'workspace' ? 'Open workspace' : link.portal.replace(/_/g, ' ') + ' portal'} →</a>)}</div> : <p className="account-muted">Portal access or the product launch URL needs configuration. Contact your administrator.</p>}<small>Product sign-in and assigned role are checked again.</small></article>;
        })}</div>{data.workspaces.length === 0 && <div className="account-card"><h3>Your first workspace starts here.</h3><p>Tell us which product you need below. Your workspace appears after provisioning and access review.</p></div>}
      </section>
      <div className="account-columns"><section className="account-card" aria-labelledby="interest-title"><p className="account-eyebrow">Find your fit</p><h2 id="interest-title">Save a plan enquiry</h2><p>Our team will review your requirements. No payment is taken and no subscription is changed.</p>
        <form onSubmit={e => { e.preventDefault(); void save(async () => { await accountRequest('enquiry', { ...intent, kind, note, id: enquiryId.current }); enquiryId.current = crypto.randomUUID(); setNote(''); setNotice('Enquiry saved. The Atlas team can review it in the private owner console.'); }); }}>
          <label>Product<select aria-label="Product" value={intent.product} onChange={e => { const product = e.target.value as IndustryToolId; setIntent({ ...intent, product, plan: product === 'company' ? 'people-quote' : 'starter' }); enquiryId.current = crypto.randomUUID(); activity(product, 'product_view'); }}>{Object.entries(INDUSTRY_TOOLS).map(([id, tool]) => <option key={id} value={id}>{tool.name}</option>)}</select></label>
          <label>Edition<select aria-label="Edition" value={intent.plan} onChange={e => { setIntent({ ...intent, plan: e.target.value as AccountPlan }); enquiryId.current = crypto.randomUUID(); activity(intent.product, 'plan_compare'); }}>{Object.entries(ACCOUNT_PLANS).filter(([id]) => intent.product === 'company' ? id === 'people-quote' : id !== 'people-quote').map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          {intent.product === 'company' && <p className="account-callout">Atlas People includes dedicated Owner/Admin, HR, Team Lead and Employee dashboards. It requires a separate company workspace and quotation.</p>}
          {intent.plan === 'enterprise-network' && <p className="account-callout">Summit is planned. This saves interest for a requirements discussion; it is not available for activation.</p>}
          <div className="account-grid"><label>Billing preference<select aria-label="Billing preference" value={intent.billing} onChange={e => { setIntent({ ...intent, billing: e.target.value }); enquiryId.current = crypto.randomUUID(); }}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label><label>Request<select aria-label="Request" value={kind} onChange={e => { setKind(e.target.value); enquiryId.current = crypto.randomUUID(); }}><option value="quote">Request quotation</option><option value="demo">Request demo</option><option value="interested">Save interest</option></select></label></div>
          <label>Your requirements<textarea maxLength={500} value={note} onChange={e => { setNote(e.target.value); enquiryId.current = crypto.randomUUID(); }} placeholder="Tell us about your workflow. Do not include passwords, bank details or business records." /></label><button disabled={busy} className="account-primary">{busy ? 'Saving…' : 'Save enquiry'}</button>
        </form></section>
        <section className="account-card" aria-labelledby="profile-title"><p className="account-eyebrow">Account settings</p><h2 id="profile-title">Profile & privacy</h2><form onSubmit={e => { e.preventDefault(); void save(async () => { await accountRequest('profile', { display_name: name, company_name: company, activity_consent: consent }); setNotice('Profile saved. Withdrawing activity consent also removes saved account activity.'); }); }}><label>Your name<input maxLength={100} value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label><label>Company / school<input maxLength={160} value={company} onChange={e => setCompany(e.target.value)} autoComplete="organization" /></label><label className="account-check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>Allow product selections and edition comparisons made inside My Atlas to help the Atlas team understand my interests.</span></label><p className="account-muted">Optional and off by default. Visible for 30 days. Turning this off and saving deletes recorded activity. We do not track public browsing, passwords, typing, invoices or AI conversations.</p><button disabled={busy}>Save profile</button></form><hr /><h3>Need support?</h3><p>Open Support inside your assigned product workspace to send a report linked to your organization.</p><p className="account-muted">Enquiries, profile details and your verified email are visible to the private Atlas owner team so they can respond. Saved enquiries are retained for follow-up.</p></section></div>
      <section className="account-card" aria-labelledby="account-support-title"><h2 id="account-support-title">Account support</h2><p>Need help with access, your quotation or your account? Send a request to the private Atlas support inbox. This saves a report; it does not send an email.</p><details><summary>Send an account support request</summary><form onSubmit={event => { event.preventDefault(); void save(async () => { await accountRequest('support', { id: supportId.current, subject, body: supportBody }); supportId.current = crypto.randomUUID(); setSubject(''); setSupportBody(''); setNotice('Support request saved. Replies from the Atlas team will appear here.'); }); }}><label>Subject<input required minLength={3} maxLength={120} value={subject} onChange={event => { setSubject(event.target.value); supportId.current = crypto.randomUUID(); }} /></label><label>How can we help?<textarea required minLength={10} maxLength={2000} value={supportBody} onChange={event => { setSupportBody(event.target.value); supportId.current = crypto.randomUUID(); }} placeholder="Do not include passwords, bank numbers or sensitive business records." /></label><button className="account-primary" disabled={busy}>Save support request</button></form></details><div className="account-grid">{(data.reports || []).map(report => <article key={report.id}><h3>{report.subject}</h3><p className="account-muted">{report.status} · {report.created_at.slice(0, 10)}</p>{report.client_update && <p>{report.client_update}</p>}</article>)}</div></section>
      <section aria-labelledby="enquiries-title"><h2 id="enquiries-title">Your recent enquiries</h2><p className="account-muted">Latest 50 requests. A quotation is a proposal; active access is shown under Your workspaces.</p>{data.enquiries.length === 0 ? <p>No enquiries yet.</p> : <div className="account-grid">{data.enquiries.map(item => <article className="account-card" key={item.id}><p className="account-eyebrow">{item.kind} · {item.status}</p><h3>{productName(item.product)}</h3><p>{ACCOUNT_PLANS[item.plan as AccountPlan]} · {item.billing}</p>{item.note && <p>{item.note}</p>}<small>{item.created_at.slice(0, 10)} · {item.id.slice(0, 8)}</small></article>)}</div>}</section>
    </>}
  </main>;
}
