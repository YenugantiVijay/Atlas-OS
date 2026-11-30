# Atlas AI — Phase 1, read-only Gemini assistant

## Repository findings and implementation plan

Reviewed 30 November 2026. React 18/TypeScript, Vite, Tailwind, React Router and TanStack Query form the application. The marketing website is separate Astro output. Supabase Auth, caller-token PostgREST RPCs and PostgreSQL RLS provide authentication and authorization. The application also has local deterministic demo data. The private owner-summary Edge Function is a separate feature and remains unchanged.

Existing integration points: `/ai` route, `AIPage`, sidebar/header/command-palette entries, `OrgContext`, `hasPermission`, the Supabase singleton, immutable `audit_events`, invoice/payment/line tables and `money.ts`/`gst-components.ts`. Existing AI was a browser rules engine with an audit-suggestion action; this action is now blocked for every role, and cloud requests cannot use that old service. Local demo queries remain deterministic and are explicitly labelled as demonstrations.

No AGENTS.md was found in the repository or its parent locations. Reviewed the existing security audit, financial report gate, daily-session/MFA migrations, product boundary migration, invoice snapshots, financial reconciliation, privacy/retention notes, API conventions and CI workflows. Baseline: 29 assistant/GST tests passed before edits.

Plan, reported before implementation: preserve `/ai` and the design system; use a new authenticated Edge endpoint; add narrow read-only RPCs; enforce tenant/financial-role/session guards at every read; reserve bounded usage atomically; retain only metadata; reuse deterministic GST logic; verify with fake Gemini responses, restricted PostgreSQL roles and existing application tests. No production systems are part of this release work.

## Capabilities and limits

Atlas AI explains stored generic invoice/GST summaries, overdue invoice previews, individual invoice checks and possible repeated payments. It also explains a small fixed set of import validation codes. It suggests review steps and cannot execute them.

It cannot create/update/delete invoices, payments, stock, customers or journals, file returns, send emails, issue bank transfers, run SQL, fetch arbitrary URLs, access files or switch organization through a tool argument. Accounting assistant access currently requires a trading workspace and owner/admin/accounts membership. School, Atlas People, staff-only and non-financial roles are excluded from these financial tools.

Expenses are explicitly unavailable; sales means issued generic invoice totals, not profit, receipts or credit-adjusted net sales. Duplicate candidates are grouped by customer/date/amount/method, not confirmed duplicate bank settlements. GST summaries exclude credit notes, filing adjustments and specialty ledgers. Stored total GST is classified using validated seller/place-of-supply codes. Component splits are derived allocations, not stored CGST/SGST ledger balances. Legacy totals and absent jurisdiction are flagged rather than inferred. Invoice validation uses Atlas's existing fixed-decimal calculations, including explicit zero and odd-paise splits. These checks do not certify HSN classification, the legally applicable rate or filing eligibility. It never overwrites stored values. Deterministic validation warnings are returned separately from model prose and displayed even if the model omits them.

No attachments or conversation persistence are implemented. School timetable uploads are a different private workflow; their existence does not authorize sending them to Gemini. Conversation context consists of at most three previous user questions; prior assistant claims are not treated as evidence. Context clears on workspace/account/role change. The server supplies the current Asia/Kolkata business date. A source-less response cannot present arbitrary model balances: it becomes a fixed missing-record message, or a deterministic supported import-code explanation. Responses are buffered, with loading/Stop controls rather than partial streaming. Plain React text rendering does not execute model HTML, Markdown or links. Source labels include authorized invoice numbers when available (otherwise a shortened record identifier). Source links open the authorized module; a source label does not grant extra record permissions.

## Architecture and security

Browser → authenticated `atlas-ai` Edge Function → verified Supabase user and DB authorization context → allowlisted read RPC → sanitized projection → official `@google/genai` SDK → bounded plain-text result with server-built sources.

The browser workspace ID is only an untrusted selector. `atlas_ai_context` derives identity from `auth.uid()`, checks the real membership, business-product/subscription access, financial-report role and current AAL2/24-hour session. Tool arguments cannot contain user, workspace, organization or role selectors. Every reader independently repeats the guards and uses the caller's existing RLS/grants; it is STABLE/SECURITY INVOKER and passes inside a PostgreSQL READ ONLY transaction. No service-role key is used. Auth is verified explicitly at `/auth/v1/user`; `verify_jwt=false` supports the existing publishable-key convention and does not make the endpoint unauthenticated. Exact origins are allowlisted.

The separate SECURITY DEFINER configuration/quota functions have empty search paths, explicit guards and anonymous/service execution revoked. They write only opt-in configuration and request telemetry; preference changes append existing safe audit events. No existing financial table, RLS policy, financial grants or production function is altered by the migration.

Fixed-field projection drops customer identity, notes, descriptions, snapshots, bank details and arbitrary fields before model context construction. Tool data is labelled untrusted. Instruction text cannot expand the registry or authorize a different workspace. Known credential/email/account patterns are redacted from question/output text, but redaction cannot reliably recognize every secret; users must not enter them. Prompts/documents/provider error bodies are not logged. Every actual provider invocation requires a prior reservation. Live authorization, sharing and the server switch are checked again before releasing the answer.

The Gemini key is server-only. The SDK is pinned to 3.6.1 in the function package and Deno import/lock; it is not a root frontend dependency. SDK/Node tooling requires Node 22+, and the Edge entry is checked with Deno 2.9.6. Automatic retries are disabled (one provider attempt per round). Tool function calls are handled manually; there is no generic executor.

## Configuration

Copy `supabase/functions/atlas-ai/.env.example` to a git-ignored `.env.local` in the same directory. Do not put a real key in the example, browser env variables, source, shell history, screenshots or chat.

- `GEMINI_AI_ENABLED`: `false` by default. Server kill switch.
- `GEMINI_DATA_POLICY_REVIEWED`: `false` by default. Explicit operator attestation that provider terms/data use were reviewed; required when enabling. This is not an automated check of Google billing or privacy terms.
- `GEMINI_API_KEY`: required only for enabled mode. Create/manage it in [Google AI Studio](https://aistudio.google.com/apikey) under the intended API/Cloud project. Restrict it to the Gemini API and follow current Google key guidance.
- `GEMINI_MODEL`: default `gemini-3.5-flash-lite`, checked against current Google documentation on 30 November 2026. Override centrally with a supported text/function-calling Gemini model. A syntactically valid model still needs entitlement in your project; unavailable models fail safely.
- `GEMINI_REQUEST_TIMEOUT_MS`: default 25000, range 1000–60000.
- `GEMINI_MAX_OUTPUT_TOKENS`: default 1200, range 100–2000 per provider round.
- `GEMINI_DAILY_ORG_LIMIT`: default 25, range 1–50.
- `ATLAS_AI_ALLOWED_ORIGINS`: comma-separated exact app origins. Local example `http://127.0.0.1:5173`; production ERP origin `https://atlas-os-8328y-erp.web.app`. No wildcard origins.
- `SUPABASE_URL` and `SUPABASE_ANON_KEY`: supplied by the Edge environment. Use the public/anon key, not a service-role key. Forward the actual user's bearer token to the DB and Auth API.

Workspace sharing also defaults off. An owner/admin must review the visible disclosure, select the sharing checkbox and save the preference. Accounts users cannot grant consent. Disabling sharing immediately blocks new reads/reservations and suppresses an in-flight answer before release. Setting the server flag false blocks new calls and is rechecked before releasing answers; provider work already received by Google cannot necessarily be cancelled or refunded.

A Google AI Pro consumer subscription does not itself guarantee Gemini API access or production quota. Atlas requires a separately configured Gemini API/Google Cloud project and appropriate provider limits/billing. No paid service has been enabled here.

Google's unpaid-service terms prohibit submitting sensitive/confidential/personal information. Use synthetic, non-confidential fixtures for unpaid API testing. Do not enable this integration for real client financial information on an unpaid API project. Review appropriate paid-service terms, client disclosure/consent and provider controls before enabling real-data use. Merely masking names does not make business financial data non-confidential. Setting the review flag is an operator attestation, not a privacy guarantee. Sources: [API keys](https://aistudio.google.com/docs/api-key), [data-use terms](https://aistudio.google.com/docs/terms), [models](https://aistudio.google.com/docs/models), [official SDK](https://github.com/googleapis/js-genai).

## Local setup and commands

Run from the repository root. The following commands prepare local dependencies and tests; they do not deploy or contact Gemini:

```text
npm ci
npm ci --prefix supabase/functions/atlas-ai --ignore-scripts
node --experimental-strip-types --test scripts/atlas-ai.test.mjs scripts/atlas-ai-gst.test.mjs
npx deno@2.9.6 check --frozen --config supabase/functions/atlas-ai/deno.json supabase/functions/atlas-ai/index.ts
npx deno@2.9.6 test --frozen --config supabase/functions/atlas-ai/deno.json --allow-env --allow-net=127.0.0.1 supabase/functions/atlas-ai/sdk.test.ts
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

For disposable DB/security tests, follow the existing database runner setup, set TEST_DATABASE_URL to a local maintenance database and ATLAS_TEST_RESTORE=1, then run `npm run test:db`. The runner creates/disposes its own test database. Never target a client database.

A local Supabase stack needs Docker and the existing Auth/MFA setup. After reviewing `npx supabase start --help`, start the local stack and apply the checked-in migration chain locally. To serve the function with a privately configured local environment:

```text
npx supabase functions serve atlas-ai --env-file supabase/functions/atlas-ai/.env.local
```

CLI 3.4 serves all local functions even when a legacy name is supplied. Do not add a global `--no-verify-jwt` override for unrelated functions. This function has its own checked config and still verifies Auth/user plus the DB context.

The current browser Supabase validator requires HTTPS. Preserve that guard. A complete local browser-to-stack setup needs a trusted HTTPS local proxy for the Supabase endpoint, with matching Auth/Edge configuration; alternatively do end-to-end browser acceptance in a separately approved staging deployment. The automated API tests use fake HTTP dependencies and the database tests use native local PostgreSQL. A running local function alone is not proof that the HTTPS browser integration or real provider delivery was tested.

For an authorized local API smoke test, use a local synthetic user with current MFA/session and a consenting synthetic workspace, send `POST /functions/v1/atlas-ai` with that user's token, an allowed Origin, JSON content type and `{workspaceId,message,history:[],requestId}`. Use a freshly generated UUID, not a reused reservation. Never paste a real token or key into logs. Tests in `scripts/atlas-ai.test.mjs` give the complete body/response shape without secrets.

## Rate, cost and audit behavior

Limits: 16 KiB actual request body, 4000-character question, three previous user questions of 500 characters each, 6000-character answer, three model rounds, eight total tools, 25 source references, 16,000-character projected data per tool. Dates are explicit, inclusive and at most 92 days apart; pagination is 25 rows with pages 0–19. GST context allows up to 250 invoices/100 lines each and fails with a narrow-range message beyond the bound; duplicate scans allow at most 1000 payments and 25 candidate groups. Queries never silently pretend a preview is the whole ledger.

Database hard caps: configured org limit (max 50)/IST day, 20 requests per user/IST day across workspaces, four requests per user/minute, two recent in-flight requests per org and 500 reservations globally/IST day. Reservations are serialized across Edge instances and cannot be refunded by cancelling or falsifying usage. Daily quotas reset at midnight Asia/Kolkata. Failed/provider/cancelled calls still count. A 429 Retry-After is a minimum wait, not a promise the daily quota has reset.

Operational telemetry: request/user/org IDs, timestamp, model identifier, safe status, allowlisted tools, token total and duration. No prompt, answer or document is stored. The requester can complete only their own reservation. Completion metadata is not a billing ledger: an authenticated caller can report its own allowed completion metadata, and provider-reported usage remains the authoritative billing source. Request telemetry is pruned after 30 days during reservation; immutable preference audit events retain existing audit behavior. Review retention with the organization's policies before deployment.

Monitor the provider's usage/quota dashboard and protected database telemetry. The app does not claim a monetary hard cap, free quota or an uptime SLA. Set provider rate/quota controls and budget alerts independently; budget alerts alone do not necessarily stop spend. A missing/disabled feature affects only `/ai`, not normal ERP operations.

## Production checklist — instructions only, not executed

1. Review the diff and run the full suites. Take/verify a backup. Apply the new migration in staging first and exercise role/tenant/MFA boundaries. Do not overwrite existing client balances to create tests.
2. Review Google project data-use terms, key restrictions, billing/quota, client consent and cost limits. Keep both flags false until ready. Never reuse the private owner-summary key/provider settings.
3. Apply migration `20261130172025_atlas_ai_read_only.sql` through the normal approved release process. It adds two private RLS-protected tables and five narrow public RPCs; no financial records are migrated. Stage first; production requires explicit approval.
4. Enter the function secrets directly in Supabase Dashboard → Edge Functions → Secrets, or use a secured ignored env file. After explicit authorization, CLI 3.4 supports `npx supabase secrets set --remote=<approved-project-ref> --env-file <private-env-file>`. Never put a real secret value in the command text. Project IDs: staging bwswqnhlebbzdxumlkih; production hrxjgbupjtikokqxjzbh. Check the target again before any write.
5. After authorization, deploy only this function with `npx supabase functions deploy atlas-ai --remote=<approved-project-ref>`. Do not use `--prune`, deploy all functions accidentally, or disable JWT checks globally. Bundle includes the shared existing deterministic TypeScript engines. Edge SDK compatibility still needs the staging smoke test on the actual hosted runtime.
6. Publish the reviewed frontend through the existing process, then use an owner/admin to opt in the workspace. Keep the provider flag false until verification is ready. The private owner console remains local.
7. Exercise live end-to-end generation with synthetic fixtures first, review usage, source links and errors, and only then opt in an approved client workspace under appropriate provider data terms.
8. Emergency off: set GEMINI_AI_ENABLED=false. Owners can also revoke workspace sharing. Existing received provider requests may still incur usage. Retain audit evidence and investigate before re-enabling.

No migrations, secrets, deployments, pushes, merges, paid infrastructure or live Gemini requests were executed as part of this implementation. A real API key and explicitly approved staging release are still needed for a live provider smoke test.

## Manual acceptance

- Owner/accounts sees `/ai`; a sales/viewer/staff-only user cannot query financial tools. School/People cannot reuse trading access.
- Disabled mode shows a useful error and ordinary ERP routes still work.
- Opt-in is explicit; accounts cannot enable it. In-flight results disappear after workspace/account/role change or revocation.
- Ask a bounded month GST summary; compare stored numbers and deterministic warnings with approved invoice examples for AP, Telangana, interstate, zero-rate and odd-paise cases.
- Request an invoice ID from another workspace, even one the user also belongs to: the selected workspace reader returns no records. Model-provided tenant parameters are rejected.
- Review overdue previews and possible duplicate candidates without assuming they are full reconciliations or duplicate bank payments.
- Try unsupported expense/import data and confirm the limitation is explicit.
- Stop, retry, simulate timeout/quota/provider errors and verify normal ERP remains usable. Cancellation does not refund usage.
- Enter HTML/script text in synthetic model output and verify inert text, keyboard navigation and mobile layout. No write/approve/log buttons exist.
- Verify there is no provider request from the browser, no SDK/key in frontend bundles and no raw question/document in logs. Inspect protected telemetry for safe metadata only.

## Future Phase 2

Any writes require a separately approved design: deterministic draft proposals, fresh permission checks, explicit human approval, idempotent transactional server APIs and immutable audit trails. Keep generic SQL/HTTP/filesystem execution forbidden. Document extraction would require a separate file policy, ownership checks, byte limits and prompt-injection handling. None of these write/upload capabilities is enabled in Phase 1.

## Verification record

Results are recorded after the final local checks below. They distinguish simulated provider behavior, real disposable PostgreSQL roles, and live provider checks that were not run.

### Executed local results

- Baseline before editing: 29 existing assistant/GST tests passed.
- Final complete Vitest suite: 1,041 passed, 39 existing skips; 123 files passed and two skipped. The first full run caught one old test still using the retired cloud rules-engine path; after correcting that boundary assertion, the complete rerun passed.
- Final focused UI/service regression rerun: 16 passed.
- Server orchestration/security and deterministic GST: 29 passed, including zero-rate/mixed-discount and stored line-subtotal checks.
- Official SDK integration: one Deno test passed against a loopback-only fake provider. It verified real SDK serialization/tool round trips and did not contact Google.
- Full browser suite: 94 passed. The first run caught an ambiguous label in the new mobile test; the corrected case and complete rerun passed.
- Private owner browser suite: four passed.
- Disposable database/security suite: 472 passed, including all 97 migrations, nine AI acceptance contracts, concurrent quota checks and synthetic restore. Test databases were disposed. This is not a restore of real production data.
- ERP, standalone People and private owner production builds passed. Existing Excel chunk-size and dependency annotation warnings remain; the SDK is not included in frontend output.
- Application lint/type checks, explicit server lint, frozen Deno check, formatting checks and repository credential hygiene passed. The scan now includes untracked implementation files and Edge Functions.
- Isolated server dependency audit: zero reported advisories. Public bundle scan: zero Gemini key/SDK/provider endpoint markers; no private-owner entry in ERP/People output.

No live provider generation or actual hosted Edge-runtime smoke test was performed. No API key was supplied. These checks establish local behavior with a real SDK/fake provider and a real isolated PostgreSQL database, not paid-provider entitlement, hosted-runtime compatibility or a production security certification.

### Commands actually used

```text
node node_modules/vitest/vitest.mjs run src/services/ai-assistant.service.test.ts src/lib/gst-components.test.ts src/lib/gst.test.ts
npm install --prefix supabase/functions/atlas-ai --ignore-scripts
npx supabase migration new atlas_ai_read_only
node --test scripts/atlas-ai.test.mjs scripts/atlas-ai-gst.test.mjs
npx deno@2.9.6 lint --config supabase/functions/atlas-ai/deno.json <five server implementation files>
npx deno@2.9.6 check --frozen --config supabase/functions/atlas-ai/deno.json supabase/functions/atlas-ai/index.ts
npx deno@2.9.6 test --frozen --config supabase/functions/atlas-ai/deno.json --allow-env --allow-net=127.0.0.1 supabase/functions/atlas-ai/sdk.test.ts
npx deno@2.9.6 fmt --check <new implementation and test files>
npm run lint
npm run typecheck
node node_modules/vitest/vitest.mjs run
node scripts/run_local_db_acceptance.mjs
node node_modules/@playwright/test/cli.js test --global-timeout=900000
node node_modules/@playwright/test/cli.js test --config playwright.owner.config.ts
npm run build
npm run build:people
npm run build:owner
npm audit --prefix supabase/functions/atlas-ai --omit=dev --audit-level=high
node scripts/audit-repository.mjs
git diff --check
```

The database command used an explicit local TEST_DATABASE_URL and ATLAS_TEST_RESTORE=1, never a hosted target. Test logs and browser artifacts were written outside the repository's tracked files. No push, commit, merge, deployment or production command was run.

### Changed-file inventory

- `.env.example`
- `.github/workflows/atlas-ai-ci.yml`
- `README.md`
- `docs/ATLAS_AI_PHASE_1.md`
- `e2e/atlas-ai-read-only.spec.ts`
- `e2e/operations.spec.ts`
- `e2e/review-regressions.spec.ts`
- `scripts/atlas-ai-gst.test.mjs`
- `scripts/atlas-ai.test.mjs`
- `scripts/atlas_ai_acceptance.mjs`
- `scripts/audit-repository.mjs`
- `scripts/run_local_db_acceptance.mjs`
- `src/features/ai/AIPage.test.tsx`
- `src/features/ai/AIPage.tsx`
- `src/services/ai-assistant.service.test.ts`
- `src/services/ai-assistant.service.ts`
- `src/services/atlas-ai.service.test.ts`
- `src/services/atlas-ai.service.ts`
- `supabase/config.toml`
- `supabase/functions/atlas-ai/.env.example`
- `supabase/functions/atlas-ai/core.mjs`
- `supabase/functions/atlas-ai/deno.json`
- `supabase/functions/atlas-ai/deno.lock`
- `supabase/functions/atlas-ai/gemini-client.ts`
- `supabase/functions/atlas-ai/gst-validation.ts`
- `supabase/functions/atlas-ai/handler.mjs`
- `supabase/functions/atlas-ai/index.ts`
- `supabase/functions/atlas-ai/package-lock.json`
- `supabase/functions/atlas-ai/package.json`
- `supabase/functions/atlas-ai/sdk.test.ts`
- `supabase/migrations/20261130172025_atlas_ai_read_only.sql`

### Staging CORS troubleshooting

The initial hosted browser smoke test returned OPTIONS 403 before the POST could run. An unauthenticated preflight confirmed the local origin was not allowed. Set ATLAS_AI_ALLOWED_ORIGINS to the exact browser origin (for local testing, http://127.0.0.1:5173), without quotation marks or a trailing slash. Keep both activation flags false during this check. The function CORS allowlist also needs x-atlas-product and x-atlas-portal because the existing Supabase client sends these headers. These headers do not grant permissions; database authorization remains authoritative. Redeploy only atlas-ai to the approved staging target after changing its code. No wildcard origin is needed.

The client now distinguishes backend transport/CORS failures from an explicit provider failure and reports gateway authentication failures safely. Targeted checks for this fix: 30 server/GST tests and 11 UI/service tests; typecheck and Edge checks are recorded separately in the execution log. No hosted secrets or function code were changed automatically during diagnosis.

### Chat interface redesign — 1 December 2026

Replaced the large stacked privacy/prompt/message cards with one responsive chat workspace. Privacy settings are on demand (automatically opened when initial consent is needed), the empty state offers four compact prompts, and suggestions collapse after a conversation starts. New chat cancels work and clears local conversation state; retry reuses the original question instead of duplicating its bubble. The composer stays inside the measured available viewport, accounting for global banners and mobile viewport changes. Enter sends and Shift+Enter adds a line; composition input is respected.

AssistantText renders headings, emphasis, lists and source markers using React text nodes only. Model HTML and URLs never become executable content or links. Source links remain server-built, deterministic warnings and professional verification notes stay visible, and request IDs are under expandable details. No API, database, provider settings or authorization behavior changed.

Verification: 15 UI/service tests and 19 affected browser tests passed, including cancellation, tenant changes, safe response formatting, consent, keyboard use and mobile composer visibility. Lint and formatting checks passed. Desktop/mobile screenshots use generated demo data, with no Gemini call. The production build, including TypeScript compilation, passed. Existing large Excel-chunk warnings remain. No push or deployment was performed.
