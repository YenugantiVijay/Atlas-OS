# Atlas OS owner console

Open the private local console with `preview-owner.cmd`, or use http://localhost:5173/owner/ when the preview server is running. It uses a separate owner session, verified owner seat and authenticator challenge. It is not a public ERP navigation item and the private build is not published to the public ERP Hosting target.

## Areas

- Overview: recorded subscription purchase metrics, declaration/trial/member counts, action queue, purchase trends, edition mix and support warnings.
- Clients: workspace search, declaration review, verified purchase recording and version-checked subscription decisions. Recording a payment does not automatically activate access or charge a bank account.
- Support inbox: real ERP/website reports, status, priority and client-facing updates through the existing guarded API.
- Purchase ledger: verified payments recorded by the owner, with references and pagination.
- Industry operations: all 17 supported tools, bound workspace counts, and aggregate member/student/staff/stock-movement/issued-invoice counts. Stock movement records are counted; incompatible physical units are not added together.
- Security & activity: assigned owner seats, database RLS coverage, observed timestamp and latest 30 recorded purchase/access/support decisions. AI input bodies and client contact details are excluded. Provider backup status, uptime and government filing are external checks rather than invented green health indicators.

The action queue includes declaration reviews, already-expired trial/access periods and deadlines in the next 14 days. Its review action opens the exact client name in workspace search. Data failures remain visible and do not become false zero-valued metrics.

## Data and environments

The preview launcher currently loads the staging database configured in `.env.local`. The header includes the actual project reference. The staging schema was upgraded from 76 to 92 migrations, matching the current application; the new owner operations API was also released to production. No owner website was published. Do not treat the preview's staging counts as production-client records.

`public.owner_operations()` is a read-only invoker wrapper around a private fixed-search-path function. Every call checks the current private owner seat and AAL2. Anonymous execution is revoked. The response bounds the queue to 12 rows and activity to 30 rows. The UI validates types, integer counts, dates, IDs and bounds before displaying them. Existing purchase, support and access mutation APIs retain their role and stale-version checks.

## Validation

The new desktop/mobile browser cases use explicitly synthetic fixtures and intercept all owner RPCs. They do not grant a demo account access to the real owner console. Tests cover navigation, client search, all industry cards, phone overflow, owner denial and API failure. Unit checks cover malformed snapshots and honest empty states. Real PostgreSQL contracts cover owner-seat/MFA/anonymous denial, bounded private output and expired-trial visibility. Synthetic preview screenshots contain fixture figures; those figures are not client records.

Run the isolated owner browser suite with `npx playwright test --config playwright.owner.config.ts`. Its synthetic Supabase settings do not depend on a developer's .env.local; the normal ERP suite retains its separate configuration.
