> Updated: online-only delivery and the 24-hour session rule supersede the earlier browser inactivity policy below. See ONLINE_ONLY_SESSIONS.md.

# Client access and website release — 30 November 2026

## Client login policies

Every person uses their own email. Creating an account or opening an industry URL grants no workspace membership. The owner assigns the organization, product and role. Parent/student records require an explicit school link. Existing organization, subscription, location and record-level checks remain in force.

New passwords require at least 12 characters. Existing passwords still work for sign-in. Both staging and production Auth configurations were updated using an explicit, minimal configuration and read back: minimum password length 12; secure password change enabled. Email confirmation, refresh-token rotation and disabled anonymous sign-in were already enabled. Existing authenticator requirements remain.

The client browser signs out after 30 minutes without interaction or eight hours in a tab session. Timestamps survive reloads in that tab; ordinary logout clears them. This is shared-device protection, not a server-side session-revocation guarantee. Database authorization and MFA remain the security boundary. Paid server session limits and breached-password detection have not been purchased or enabled.

New team invitations default to Viewer. The invitation form explains each role. Use Sales for quotes/orders, Inventory for stock work, Accounts for finance, and Admin only for trusted workspace managers. Viewer is read-only but may see sensitive business records: do not invite someone without a business need. Employees and parents should use their assigned restricted portals instead of broad workspace roles. Remove memberships when someone leaves.

## Website content and typography

A shared reading hierarchy applies to all generated pages. Body paragraphs are readable at 16px, headings have a consistent rhythm, and feature, product, security, login, pricing, support and contact copy is shorter. Technical limitations and legal/calculator guidance remain available rather than being replaced by broad compliance promises.

The homepage pairs an equal-size headline and animated workflow line. Typing is slower, pauses between phrases, stops after one cycle, includes pause/resume, and becomes static for reduced-motion preferences. Reserved phrase dimensions prevent layout jumps.

## Pricing

Sprout: ₹499 monthly or ₹4,990 yearly (₹998 saving versus 12 monthly payments).
Stride: ₹999 monthly or ₹9,990 yearly (₹1,998 saving).
Summit remains planned, with indicative budgets only; it cannot be activated as an available product.

The toggle shows the full yearly amount, not a monthly equivalent billed annually. Both cycles have the same features. The comparison distinguishes procurement and supplier reviews, planned branches, and unavailable live GST filing/IRN/e-way bill registration. Prices remain proposed quotations excluding applicable tax. No user, storage, support SLA or free production entitlement has been invented. Each quotation defines its organization and industry scope.

Design references reviewed: https://www.zoho.com/in/books/pricing/ and https://busy.in/pricing/ . Atlas copy, feature claims and prices are based on its own implemented scope.

## Validation

57 website browser checks passed across all core routes and industry destinations, lead-form success/failure behavior, monthly/yearly totals and savings, desktop/mobile layout, reduced motion and the complete typing cycle. All 69 generated pages passed the static route/content verification. Targeted organization/MFA/session tests passed (36), plus the new safe-invitation-default test; both hosted-auth configuration harness tests passed. ERP and website production builds and lint passed before release.

The hosted email-code configuration was also aligned to the existing six-digit form, with a ten-minute expiry. Fresh delivery to a real inbox still needs the account holder's confirmation; no customer email was sent during these tests.

Hosted default email templates could not be customized: Supabase returned entitlement_required for free-tier default email. No upgrade or paid SMTP was enabled. The form now supports following a sign-in/verification link as well as entering a code. Production Site URL is corrected to the ERP origin; staging retains its localhost preview. Client-facing signup and recovery delivery still requires a configured production SMTP provider and inbox verification before onboarding external customers.
