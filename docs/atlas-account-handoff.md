# Atlas Account and separate product access

Implemented locally on 1 December 2026. No push, hosted migration or deployment was performed for this change.

## What is implemented

1. `/account/` is a separate customer entry in the public ERP build. It does not mount OrgContext, workspace onboarding, a demo company or the ERP sidebar.
2. Customers use the existing Supabase identity service, verified email, password or email code, and an authenticator. Account sessions use `atlas-account-auth`; existing product portal sessions retain their own storage keys. The server checks the original daily session lifetime, not just the refreshed token expiry.
3. My Atlas lists only the signed-in user's active memberships and their bound products, subscription state, period end and server-derived role portals. Portal URLs contain product, workspace and portal identifiers only. The destination checks access again. A forged/unassigned `org` query now raises an error rather than falling back to another organization.
4. Saved requests distinguish interest, demo and quotation; monthly/yearly preferences persist through the pricing link and email return URL. Summit remains planned. A customer cannot create a workspace, set roles, record a purchase or activate a subscription through the account APIs.
5. Atlas People remains the standalone `company` product on its own site/build, with its existing Owner/Admin, HR, Team Lead and Employee dashboards. Company enquiries force `people-quote`, never an ERP edition. Neither an ERP enquiry nor an ERP subscription unlocks People.
6. The local private owner console has a Sales enquiries section: stage filter, 25-row pagination, contact/profile details, request, follow-up date and private notes. Updates use an expected timestamp to reject concurrent edits and produce an owner audit event. Stages are new/contacted/quoted/closed. Purchase verification and subscription provisioning remain the existing separate processes.
7. Optional account activity is off by default. Only My Atlas product selections and edition comparisons can be recorded, with a 50-event daily ceiling. The owner sees aggregates from the last 30 days only when consent is still enabled. Saving an opt-out deletes that customer's activity. Older rows are lazily pruned on that customer's next activity submission; no scheduled physical retention job is claimed. Public website page views, passwords, keystrokes, business records and AI conversations are not collected by this feature.
8. Account support requests use the existing private support inbox. Author and contact email come from the verified account, never the submitted body. Customers can see their own latest 30 reports and published client updates. Requests are idempotent and rate limited; saving a request does not send email.

## Boundaries

- This provides one account identity, not cross-domain single sign-on. Each product checks its session and can require sign-in/MFA again. Credentials and refresh tokens are not transferred in launch URLs.
- Email confirmation uses PKCE and must return to the same browser/device that started the flow. A new account requires email delivery configuration; browser tests use intercepted responses and do not prove real SMTP delivery.
- Public browsing remains available without registering. Customer relationship information is available only to the customer and the existing private owner seats. Workspace business records are not added to the sales pipeline.
- My Atlas shows at most 100 assigned workspaces and 50 latest enquiries. It labels these limits; very large customer portfolios will need pagination before rollout.
- Enquiries and support records are retained for follow-up. No account-deletion or paid checkout flow is introduced.

## Staging release steps

1. Review the changed files and `20261130190117_customer_account_and_enquiries.sql`. It adds three private RLS tables and two narrow RPCs; it does not rewrite subscriptions or existing financial records.
2. Configure `VITE_ERP_APP_URL` and `VITE_PEOPLE_APP_URL` for the **same backend environment** used by that account build. A missing People URL is shown as unavailable rather than silently sending staging users into production. `.env.example` documents the public production URL values. Never put service-role keys in Vite/Astro variables.
3. In the staging Supabase project's Auth URL configuration, allow the exact account return URL (local development `http://127.0.0.1:5173/account/`; the chosen hosted staging account URL when available). Keep confirmations enabled. Ensure the email template supports a confirmation link and, for code sign-in, includes the OTP token. Configure/test your SMTP provider before inviting clients.
4. Review a dry run, explicitly targeting staging:

   ```powershell
   npx supabase db push --remote=bwswqnhlebbzdxumlkih --dry-run --skip-vault
   ```

   Only after reviewing the listed migrations, apply to staging using the same target and run another dry run. No command in this handoff was run against a hosted database.
5. Build the ERP/account entry using staging environment configuration. The ordinary production command is `npm run build`; a staging build must explicitly use the staging Vite mode and matching URLs. Verify `dist/account/index.html` exists. Keep `dist-owner` private/local. `npm run build:people` remains the locked company build with production configuration, so do not use it as a staging build without explicitly preparing a matching staging release process.
6. Configure the marketing build's `PUBLIC_APP_URL` to that ERP/account host. Build the Astro website. The header, `/login/`, pricing and company page then expose the customer account links. No credentials are passed through them.
7. Manually verify with fictional users: registration email and same-browser callback; authenticator setup; sign-in; saved quote with yearly preference; company enquiry stays separate; one user with two independently assigned products; owner follow-up; client support reply; consent opt-out; daily expiry. Repeat negative tests with an unassigned organization link.
8. After staging acceptance, review the production migration dry run separately. Production may also have an earlier, pending AI migration; do not assume the account migration is the only pending migration. Build/deploy only the intended public ERP and website targets, never the private owner target. Publishing is a separate authorized action.

## Verification

See the task's final test results and the local logs under `C:/Users/VIJAY/Documents/Codex/2026-11-26/ch/work/account-*`. Native database tests use disposable localhost PostgreSQL, real restricted roles, and a logical restore. Browser tests use synthetic records and intercepted APIs; they make no real payments, send no real emails and consume no Gemini quota.

### Completed local results — 1 December 2026

- Full unit suite: 1,052 passed, 39 skipped; 124 files passed, 2 skipped.
- Native database suite: 480 passed, including eight account contracts and isolated logical restore verification across 113 tables.
- Workspace browser regression: 100 passed, including six account cases and existing People payroll/ERP cases.
- Final account-only browser checks: eight passed after PKCE isolation, plus two additional support/draft checks passed.
- Marketing browser suite: 61 passed, including pricing intent and separate People quotation links.
- Private owner browser suite: five passed, including sales follow-up and daily expiry.
- Focused configuration/account-model unit suite after configuration extraction: 15 passed.
- TypeScript, lint, repository hygiene/credential scan and whitespace checks passed. Public ERP/account, People, private owner and Astro production builds completed. Existing large-bundle warnings remain.
- Output boundary check: public account entry present; private owner HTML absent from public output; account entry absent from People and private owner outputs.
- Synthetic website build output was replaced with the normal production-configured Astro build after browser testing.
- No live SMTP, real purchase, hosted database mutation, Git push or deployment was performed. These are local verification results, not a claim that the new feature is already live.

## AI plan entitlements — 1 December 2026

This change is local only. Release the new plan migration, Edge Function and public builds together after staging acceptance.

- Sprout has no cloud AI entitlement.
- Stride requires an active, unexpired paid ERP subscription. It includes 100 accepted questions per organization per India-time calendar month. Questions are shared across members, with organization/user daily limits of 20 and existing concurrency/burst safeguards. Accepted attempts count even if the provider fails or the user cancels. There is no carryover or automatic overage charge.
- Summit has no fixed monthly question allowance. It retains a 50-question daily organization/user fair-use ceiling, the deployment-level daily cap, system capacity and provider limits. Do not advertise this as unrestricted or guaranteed unlimited AI. Summit remains a planned commercial rollout in the website; adding its AI capability does not mark planned branch features available.
- Summit adds deterministic invoice-tax validation and possible duplicate-payment review tools, plus up to eight data-tool calls per question and four model rounds. Stride has the five basic read-only tools, at most three tool calls and three model rounds. Both retain the same authorization, financial roles, consent, MFA and read-only safeguards.
- Missing, trial, expired and other non-active subscriptions do not receive paid cloud AI access. The local deterministic demo remains available independently of Gemini.
- Product permissions take precedence over the plan. Atlas People/company and school products do not inherit the ERP financial AI reader. Existing company dashboards and subscriptions remain separate.
- Database reservation serializes quota checks across Edge instances. Neither client input nor a direct RPC caller can grant a higher plan quota. The model sees only its plan's allowed tools; invented advanced calls are rejected. Authorization and plan are rechecked before releasing a generated response.
- The plan status API supplies current eligibility and monthly remaining questions. The assistant displays the allowance and blocks its send control when the monthly allocation is exhausted. It refreshes status after requests.
- AI request metadata retention is now 90 days, pruned during reservations, so a 31-day calendar month cannot lose early-month quota records. Prompts and financial content are not added to this metadata table.

### Release order

1. Review and dry-run pending migrations against staging. New migration: `20261201014409_ai_plan_entitlements.sql`. It depends on the existing read-only AI migration; the earlier customer-account migration may also still be pending. Review the complete list before applying anything.
2. Apply the reviewed migrations to staging, then deploy `atlas-ai` to the same staging project. This code fails closed when the plan fields are absent from the context RPC; do not deploy only the new Edge Function against the old context definition.
3. Keep provider credentials server-side and retain the existing server feature flag, provider data-policy review and workspace opt-in. Provider/deployment daily caps can be lower than the commercial maximum, including the deliberately low fictional-data staging cap. This change does not increase those secrets or enable a provider automatically.
4. Build/deploy the matching ERP/account app and website, test with synthetic active Stride/Summit subscriptions, and verify expired/trial/Sprout and separate People access are denied. Configure actual client provider data handling before sending confidential data.
5. Only after staging acceptance, repeat the reviewed release for production. The private owner console remains local. No hosted migration, function deployment, purchase, Git push or plan upgrade was performed during implementation.

### Local checks for this change

- 484 native database contracts passed, including paid-plan exclusion, monthly quota and India-time reset, advanced tool denial, daily fair use, downgrade and company isolation; isolated restore passed.
- 17 assistant-page/client-service tests passed.
- AI endpoint/orchestration and GST tests, Deno lint/type checks and the official SDK loopback mock test passed; no Gemini calls were made.
- Assistant browser regression passed; all four targeted pricing/billing/customer-account browser checks passed.
- Public ERP/account build, website build/verification, TypeScript, lint and repository credential scan passed. Existing bundle-size advisories remain.

## Atlas People commercial setup — 1 December 2026

Implemented locally; not deployed. Separate company login page: `/company/login/`. It links to the existing standalone company host and its isolated role sessions. Users retain their individual Atlas identity; this does not grant ERP/school access or cross-domain SSO.

### Published introductory company plans

- People Orbit: INR 799 monthly.
- People Orbit Annual: INR 7,990 yearly, paid upfront.
- People Orbit Lifetime: INR 29,990 once, with no subscription renewal for the covered scope.
- Each covers one company and up to 25 stored staff records, including historical records. Do not describe this as 25 active seats with unlimited archives. A larger-team agreement needs a separately reviewed scope before selling it; the current server rejects creation beyond the 25-record scope.
- Included: existing Owner/Admin, HR, Team Lead and Employee portals; attendance and breaks; leave and reports; reviewed payroll, payslips and protected bank records. No ERP, school, AI credits, automated statutory filings or bank-transfer service is included.
- Lifetime means the included company features for the operating lifetime of Atlas People, subject to this scope. It does not promise unlimited infrastructure or every future paid service. Publish and agree these terms before collecting payment.

### Two-month trial

The company owner/admin starts the trial in the company dashboard after the workspace declaration is approved. It lasts two calendar months in India time, not a fixed 60 days. The original registration name is available during trial. No card, automatic debit or automatic renewal is introduced.

Trial claims are private and unique by company workspace and hashed PAN identity. Repeating the trial call does not extend dates, and creating another workspace with the same company identity cannot restart it. Existing ERP and school trial periods are unchanged. Review real company identity as part of your approval process; these controls do not constitute government identity verification.

### Manual payment and activation

1. Customer chooses monthly, yearly or lifetime inside the company dashboard. The price comes from the server, and creating the request grants no paid access.
2. Provide your verified receiving UPI/bank instructions through the existing account support flow. No bank account or UPI address was invented or published by this change. Configure your actual receiving details and commercial/tax documentation before inviting paying clients.
3. Customer pays outside Atlas and submits the bank/UPI reference. The request becomes submitted, never automatically approved.
4. In the **local private owner console → Company payments**, verify settlement directly in your bank, enter the exact received amount and actual bank settlement date, and explicitly confirm verification. A reference or screenshot alone is not proof.
5. Approval atomically records a distinct `people_orbit` purchase, records the private owner audit event, activates only that company subscription and unlocks branding. A duplicate reference, wrong amount, stale review or invalid company prevents the whole transaction. Rejection leaves access unchanged and allows the customer to correct a declaration.
6. Monthly/yearly periods use calendar arithmetic in India time and preserve remaining trial or active paid time. Lifetime uses PostgreSQL's real infinite timestamp, not an invented distant expiry. The client safely displays lifetime status. Normal cancellation and server authorization continue to apply.
7. Payment queue and changes are private-owner-only with MFA/current daily sessions. Company owners/admins can see only their own company orders. Staff/HR/team leads cannot verify payments or change company billing through these APIs.

Company name customization, logo and contact/address details are available after verified payment while paid access is active. The organization update trigger enforces the branding gate even through the pre-existing Settings update path. Raster data-image logos are bounded at 200,000 characters; SVG and remote image URLs are rejected. All normal business-role access controls remain in force. The company header displays the stored company name and logo. Previously stored business history is not deleted on trial/subscription expiry.

### Release and verification

New migration: `20261201020452_people_trial_billing_branding.sql`. Review it together with all earlier pending account/AI migrations using an explicit staging dry run. Test the complete company flow with fictional identities and bank references before production. Never deploy `dist-owner`; the owner console remains local. The People production build remains locked to the company product.

Completed local tests: 490 database contracts including restore, trial replay/identity boundaries, unpaid branding denial, exact manual verification, lifetime and monthly/yearly activation, company-vs-ERP isolation and staff scope; 65 targeted UI/permission/organization tests; five private owner browser regressions; two company website/login/mobile checks. Builds and repository checks are recorded in the task's final results. No real payment, hosted migration, Git push, live deployment or email send was performed.

### Recommended next differentiators — not implemented in this change

1. Guided company setup and imports with validation and an explicit readiness checklist.
2. A role-scoped approval/exception inbox for missing checkouts, pending leave and payroll review.
3. Employee offboarding/archiving with preserved attendance and payslip history, followed by active-seat-based commercial plans. This should precede selling a license that promises unlimited historical staff records.

Final People verification update: 491 native database/restore contracts passed, including cancellation protection so a previously paid or cancelled company cannot regain access through the free-trial endpoint. The final company/owner payment UI tests, public app and private owner builds, 65 targeted regression tests, five private owner browser tests, two company website browser tests, website verification, lint and repository credential scan passed. The bank settlement date is recorded explicitly. No hosted state or real payments were changed.

### Website account correction — 1 December 2026

Customer website accounts now use verified email plus a live server session no older than 24 hours; authenticator enrollment is not required for My Atlas. Product portals, private owner actions, storage and financial APIs retain their existing authenticator checks. The pre-request exception is limited to the exact `/rpc/atlas_account_request` path, and that RPC independently validates the account/session. New migration: `20261201040514_website_account_email_session.sql` (applied to staging only so far).

Email-code entry now renders six visual blocks with one accessible native input for typing, paste and autofill. Signup retains username, password confirmation, code expiry and resend cooldown. User confirmed staging email delivery after replacing the Gmail App Password.

Verification: 12 account browser tests; 491 local database contracts; typecheck and lint; hosted staging rolled-back fictional AAL1/customer-versus-workspace test; staging critical security check; deployed mobile code-box inspection all passed. Staging ERP preview version `325376882cde3135`. No production frontend deployment or production application of this newest migration in this correction.
