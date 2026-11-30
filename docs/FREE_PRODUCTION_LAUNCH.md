# Atlas OS: free hosting and client launch runbook

Reviewed 30 November 2026 against merged revision f221f4824c6bf769e8f950f4d6bdf7252909124f. This is an operating guide, not a certification that every real-world transaction or external service has been verified.

## 1. What is already online

- Website: https://atlas-os-8328y.web.app
- ERP and school tools: https://atlas-os-8328y-erp.web.app
- Atlas People: https://atlas-os-8328y-people.web.app
- Company product explanation: https://atlas-os-8328y.web.app/company/
- Private owner console: local preview only. Never publish dist-owner.

Firebase Hosting serves the static browser builds. Supabase provides the database, authentication and server functions. Keep this architecture; hosting the frontend does not replace the backend. People has its own locked product entry and workspace/subscription boundary.

The sites are deployed already. A small supervised pilot is the next step. Unrestricted client onboarding is pending the email, recovery and client acceptance steps below.

## 2. Keep hosting within the free budget

1. Open https://console.firebase.google.com/project/atlas-os-8328y/overview and check the billing plan. Keep Spark; do not enable Blaze or add paid services for this launch. The CLI project metadata does not establish the billing plan.
2. Open Hosting usage. Website, ERP and People share the project's quota. Keep the existing web.app addresses and HTTPS; a purchased domain is optional.
3. Open https://supabase.com/dashboard/project/hrxjgbupjtikokqxjzbh and the organization billing page. The organization was confirmed on Free. Production is healthy, with approximately 19 MB of database data and 96 migrations applied. Staging and production already occupy the two free active-project slots.
4. Check database, storage, egress and auth usage weekly and before importing client files. Configure usage notifications available in the dashboards.

Firebase currently documents 10 GB Hosting storage and 10 GB monthly transfer at no cost. Quotas are project-wide. Spark can block deployment or stop serving after limits/grace periods. Supabase currently includes 500 MB database per project, 1 GB file storage, 5 GB egress and a separate 5 GB cached egress allowance. Free projects may pause after a week of inactivity and have no uptime SLA or automatic backups/PITR. A free pilot cannot promise uninterrupted paid-service reliability. Do not use artificial keep-alive traffic as a substitute for a reliability plan.

Sources checked 30 November 2026: [Firebase Hosting quotas](https://firebase.google.com/docs/hosting/usage-quotas-pricing), [Supabase plans](https://supabase.com/pricing). Recheck allowances before offering a commercial service contract. When revenue permits, prioritize database availability and recovery; the frontend can remain on Firebase's free allowance while usage fits.

## 3. Configure verification and password-reset email

Email confirmation is enabled; Google sign-in is currently disabled. Public Auth settings do not expose whether custom SMTP is configured. Actual delivery to a non-team client address has not been demonstrated. Supabase's default sender is restricted to project-team addresses, currently two messages per hour, and is unsuitable for client onboarding. See [Supabase SMTP guidance](https://supabase.com/docs/guides/auth/auth-smtp).

For a very small zero-cost pilot, an eligible dedicated Gmail account with an App Password is a possible SMTP sender. This is a temporary pilot option with provider limits, not a delivery SLA. A transactional provider with a verified domain is the better next step when the budget permits. A provider's test domain may send only to the account owner; verify recipient restrictions before choosing it.

1. Use a dedicated business-controlled sender mailbox. Enable Google 2-Step Verification. Open https://myaccount.google.com/apppasswords and create an App Password named Atlas Auth. Some account/security policies do not allow App Passwords; if unavailable, choose a compatible transactional SMTP provider instead. Never use your ordinary Google password.
2. Open the production Supabase dashboard, Authentication, Email/SMTP settings (the menu label may change), and enable custom SMTP.
3. Set sender address to that same Gmail address; sender name Atlas OS; host smtp.gmail.com; TLS/STARTTLS port 587; username the full Gmail address; password the generated App Password. Enter it directly in the provider dashboard. Never send it in chat, put it in VITE_/PUBLIC_ variables, or commit it.
4. Review Authentication URL Configuration. Allow only the exact deployed website, ERP and People callback/recovery URLs required by the application. Retain the private owner's actual local development callback only where needed. Avoid broad wildcard production redirects. Check the configured Site URL and email templates against the application's code-based confirmation flow before changing them.
5. Review Auth email rate limits. Keep limits conservative and within the sender's allowance. Do not disable email verification or MFA to make onboarding appear to work.
6. With a consenting test user outside the Supabase team, exercise signup, confirmation, login, MFA enrollment/challenge, logout and password reset in a private browser window. Check inbox and spam, expired/wrong code rejection, reset completion and renewed login. Use the ERP and People entry points separately. Record date, recipient provider and outcome without storing passwords or codes.
7. Exercise the application's 24-hour reauthentication boundary, including an already-open tab and server access after expiry. Browser password-manager suggestions are optional browser behavior; MFA must still be required.

Gmail setup references: [SMTP settings](https://support.google.com/mail/answer/7104828), [App Passwords](https://support.google.com/accounts/answer/185833), [sending limits](https://support.google.com/mail/answer/22839). Provider abuse restrictions can be stricter than published upper limits. Do not promise a particular delivery volume based on the nominal daily limit.

No live emails were sent by this audit. Complete the dashboard setup privately, then perform the consented delivery check before client invitations.

## 4. Website enquiries are a separate service

Production demo/contact forms currently display an unavailable notice because production lead delivery and Turnstile are not configured. Automated tests use synthetic endpoints and do not prove live delivery.

To enable forms, configure the existing submit-website-lead Edge Function with its server-side mail-provider credentials and rate-limit database access. Configure Cloudflare Turnstile for the actual website hostname. Set PUBLIC_LEAD_ENDPOINT and PUBLIC_TURNSTILE_SITE_KEY in the website build environment; only these public values belong in the browser. Keep mail-provider secrets on the server. Rebuild, test success/failure/spam rejection with consenting recipients, then publish the website. Until configured, use the contact method displayed by the site and explain that booking is assisted. Do not mark enquiry delivery complete just because the page loads.

## 5. Accounts and security before the first client

- Give each client their own account, product workspace and subscription. Never share Vijay's credentials or reuse his organization for another school/company/shop.
- Require MFA; keep browser and operating-system accounts private. Atlas checks the session lifetime on the server as well as in the UI. Do not promise that Google will always remember credentials.
- Assign the minimum role. HR, team leads and employees receive only the records and team links they need. A team lead is not automatically an administrator. School parents/students must be explicitly linked to student records.
- Assign stall/depot locations explicitly. Validate access with two separate organizations and two roles. Include a direct URL/API attempt for another organization's record and confirm rejection.
- Have owners review bank details and payroll approval separately. Atlas records accounts/payments; it does not initiate bank transfers or provide a live bank feed.
- Keep production secrets out of Git and frontend bundles. Keep the private owner build local. Protect recovery codes and backup keys separately.

Every application table has RLS enabled. Advisor notices remain: guarded SECURITY DEFINER API functions, intentionally policy-free private RPC-only tables, and disabled leaked-password protection on the current plan. Performance notices include foreign-key/index and policy-evaluation suggestions. These require contextual review; do not revoke all RPCs or delete unused indexes merely to clear the advisor. This audit is not a penetration-test certification.

## 6. Backup and recovery before storing important records

Follow [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md). An encrypted production export from 29 November exists locally; decryption/checksums passed. Key access was restricted, with the user's approval, to their Windows account, SYSTEM and Administrators. No complete restore of that actual production archive has been performed. The synthetic restore suite is separate evidence.

1. Create a new encrypted export before a migration/import and at least daily during active client use. Use an explicit production project ID and a new archive directory. A failed export without a valid manifest is not a backup.
2. Verify each manifest and encrypted archive. Keep the key separate and maintain a secured recovery copy. Do not share archive and key together.
3. Schedule a supervised restore into a compatible isolated Supabase environment. Compare application/auth/storage metadata, then validate roles, MFA and representative transactions. Never restore over production to rehearse. The two-project free limit must be considered when choosing the disposable environment.
4. Back up Storage object bytes separately if used; the database exporter covers metadata, not file contents or external provider settings/secrets. Production currently has no Storage buckets. Timetable records stored in database tables are covered by the database export.
5. Local preparation was the user's chosen scope. A backup on the same PC cannot protect against losing that PC. Establish independent secure storage before promising disaster recovery, and choose a retention schedule appropriate to client records.
6. Agree with each client on recovery time and acceptable data loss. Do not promise zero loss on this setup.

## 7. Real-client acceptance

Use [HANDOVER_COMPLETION.md](HANDOVER_COMPLETION.md) and the [blank setup workbook](https://atlas-os-8328y-erp.web.app/templates/Atlas-Client-Handover-Templates.xlsx). Opening figures are still required; the audit cannot invent them.

- Eight stalls: enter actual names, staff assignments, opening cash and physical SKU/batch stock. Reconcile a complete day's cash, UPI, sales, wastage, returns, transfers and closing count. Investigate every variance.
- School: enter real fee heads and one approved charge/receipt example. Compare expected balances, partial payment, concession/reversal and printed receipt. Validate staff IDs, authority-assigned positions, attendance, mobile timetable access and linked parent access.
- Distribution: before launch, test a real agreed price list and tax treatment, batch/expiry, partial dispatch, return and freezer/location transfer. Dispatch invoice reviews are drafts: they do not automatically issue statutory invoices, create receivables or settle payments. Avoid posting stock twice across specialty and generic ledgers.
- ERP: have the client's accountant review GST registration, HSN/rates, place of supply, taxable discounts, CGST/SGST/UTGST/IGST, rounding and credit notes. Test one complete invoice-payment-ledger-stock chain against approved expected values.
- Payroll: validate attendance/day rates and manually reviewed PF/ESI/PT/TDS inputs with the client's payroll adviser before approving payments.
- E-invoice/e-way bill screens provide readiness/draft/export workflows. They do not establish NIC/GST government submission or legal applicability. Do not market them as live government integration.

Production currently has zero generic invoices and products, so the zero financial-invariant violations found here do not constitute reconciliation of live client books. Synthetic tests cover generated scenarios, not physical cash, bank settlement or statutory sign-off.

## 8. Repeatable release process

Work from the reviewed Git revision; keep lockfiles. Run lint, typecheck, unit tests, browser tests and the isolated database acceptance suite. Test migrations against staging before production, use explicit project targets and take a verified backup. Never run fixture builds against production data.

Production frontend commands from the repository root:

```text
npm run build
npm run build:people
npx firebase-tools deploy --only hosting:erp --config firebase.erp.json --project atlas-os-8328y --non-interactive
npx firebase-tools deploy --only hosting:people --config firebase.people.json --project atlas-os-8328y --non-interactive
```

Website commands from atlas-os-website:

```text
npm run build
npm run verify
npx firebase-tools deploy --only hosting --project atlas-os-8328y --non-interactive
```

Use the real production public Supabase environment for these builds. Website browser tests deliberately build with synthetic lead endpoints; rebuild in a clean production environment afterward. Never publish that fixture build. Never deploy dist-owner. After publishing, check HTTPS, product/role login entry points, mobile layout and the release's bundle identity. Keep the previous known-good revision available for frontend rollback; database rollback requires a reviewed recovery plan.

## 9. Evidence and launch decision

The merged revision's GitHub application and website workflows are green. Fresh local database acceptance: 463/463, including synthetic restore. Fresh typecheck passed. Production dependency audit: zero reported npm advisories. Website's scoped dependency check passed; its narrowly documented advisory exception is not a zero-advisory claim. Production migrations are up to date. The merged CI job ran 1,031 unit/component tests successfully (39 skipped), 93 application browser cases and four private-owner browser cases. Fresh local owner browser checks also passed four cases. Fresh local unit attempts stalled before reporting results and were stopped; they are not counted as passes. Initial local application browser attempts were interrupted by a total-suite deadline and then a Windows watcher crash while Astro replaced generated website files. The watcher now ignores independently generated website output; its verification is recorded below. All three live sites returned HTTP 200 over HTTPS with nosniff headers. No Content-Security-Policy response header was present; a tested CSP rollout remains additional browser hardening, not evidence of a current exploit.

CI evidence: https://github.com/YenugantiVijay/Atlas-OS/actions/runs/46388523700 and https://github.com/YenugantiVijay/Atlas-OS/actions/runs/46388490793 .

Show clients a supervised demonstration now, with clear feature boundaries. Start a small pilot only after email delivery, recovery preparation and the relevant client's acceptance examples pass. Do not promise unrestricted production readiness, automatic government filing, bank transfers, zero bugs or an uptime guarantee from this evidence.


### Fresh local verification after the watcher fix

- Database: 463/463, including isolated synthetic restore; disposable server stopped afterward.
- Website: 60/60 browser tests, source check and canonical build verification passed. Production website output was rebuilt in a fresh environment after synthetic tests, without publishing fixtures.
- Application: 92/93 passed in the final full local run; the workbook import case timed out at 30 seconds. Both workbook import cases then passed alone in 11 seconds total (the previously timed-out case took 2.3 seconds). This is a full-run timeout with a passing targeted retry, not a claim of one clean local full run.
- Private owner console: 4/4 browser tests. Lint, typecheck, repository hygiene and diff checks passed.
- The independent production website rebuild completed while the corrected application dev watcher remained running, without the previous EBUSY crash.
- New review branch CI must still be checked independently of the green merged baseline. PR: https://github.com/YenugantiVijay/Atlas-OS/pull/161 .

No production data, migrations, hosting deployments or billing plans were changed during this audit. Actual email delivery and the production archive restore remain launch gates.
