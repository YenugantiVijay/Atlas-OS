# Online-only delivery and daily sessions

Current policy, 30 November 2026. This supersedes earlier PWA/install and 30-minute/eight-hour browser-session guidance.

## Client explanation

Atlas OS runs online in a current browser. One browser product keeps packaging, setup and maintenance costs lower while the available budget focuses on everyday business and school workflows. Internet is required. No software installation, native package or offline accounting is offered in this release. Document templates, timetable files and report exports remain available.

The website's Online access page explains the policy. Every industry links to an online workspace; old download URLs forward to those workspaces. The old installation manifest and install script are removed. A retirement worker removes only Atlas's former public PWA caches and unregisters itself. It never caches or intercepts business responses. Existing browser shortcuts can still open the online application.

## Remembering credentials

Atlas uses standard username/current-password autocomplete fields. On a personal device the account holder can accept Chrome/Google Password Manager's Save prompt. This is optional and controlled by the browser; purchasing a subscription cannot force Google to remember a password. Atlas does not put plaintext passwords into application browser storage. Shared/public devices should not save credentials. Official instructions: https://support.google.com/chrome/answer/95606 .

## Rolling 24-hour security rule

Each session has a fixed deadline 24 hours after the server-created authentication session. Activity, token refresh, a new tab or restarting the browser does not reset it. After expiry the user signs in again (browser autofill may fill email/password) and verifies the authenticator. A fresh login starts a fresh session. The rule applies across subscription editions; product, organization, role and linked-record checks continue independently.

The existing PostgREST pre-request hook now validates the signed session ID against auth.sessions, user ownership, creation time, not_after and AAL2. It rejects missing, malformed, deleted, future-dated or expired sessions with PT401. This covers Data API table reads and privileged RPC requests. Storage has an additional restrictive daily-session policy. No client can insert auth.sessions rows.

The browser timer derives its deadline from authentication-method timestamps in the access token, checks on wake/focus and every ten seconds, and signs out locally. API PT401 responses also trigger sign-out, including when timing metadata is unavailable. The server blocks expired requests regardless of browser clock or local state. On a sleeping/closed device there is no background UI action; expiry is enforced when it resumes or makes a request. Existing sessions older than 24 hours must sign in again after deployment.

This is an application/API access deadline; it does not claim to erase already downloaded documents or revoke every previously issued external link. No paid Supabase session feature or email service was enabled. The existing production SMTP setup/delivery confirmation remains a separate onboarding requirement.

## Validation

439 real PostgreSQL acceptance contracts passed, including nine new daily-session boundary/ownership/revocation cases, financial workflows and database restore checks. 42 targeted client/owner/session unit checks and two worker-retirement checks passed. Website tests covered 58 unique cases across the complete run and focused legacy-link rerun. Four owner-console browser checks also passed, including advancing a refreshed session across the original 24-hour deadline and observing sign-out. Online-only browser verification confirmed worker/cache retirement and no offline business fallback. ERP and website builds, generated-page verification and lint passed. The new migration was deployed to staging first, verified, then production. Live metadata confirms the request guard, restrictive storage policy and absent anonymous/helper or client/session-write grants. Security advisor counts are unchanged from the prior audit.
