# Pharmacy and Grocery workspaces

Both tools appear in the unified industry menu and have separate product access, browser sessions and company workspaces. Their dedicated desk is `/retail-desk`. Business operations require an authorized cloud account and valid workspace access. The demo can edit local example product profiles, but does not simulate issued invoices, prescription registers or refunds.

## Pharmacy setup and supply

1. Create a product without opening stock, using the actual sale unit. Create a different SKU for every medicine batch; a batch is not selected independently from its SKU.
2. In **Pharmacy desk → Batch & pack profiles**, enter batch, expiry, manufacturer, barcode reference, MRP inclusive of tax per base unit, pack reference and the schedule verified from the product label. Medicine name, strength, form and storage notes are reference fields, not medical advice. Do not infer a schedule or tax rate from the product name.
3. Receive the verified supplier quantity against that SKU. After stock movements exist, its batch, expiry and pack identity cannot be changed. Use a different SKU for a different batch. Quarantine/recall controls block supply and retain a reason.
4. In **Retail / wholesale billing**, select the customer, stock and quantities. Retail supplies require pharmacist and seller-licence references. Schedule H/H1 retail supplies additionally require patient, prescriber and prescription references and a non-future prescription date. Wholesale supply requires buyer-licence reference, validity and delivery reference.
5. The operator reviews the actual documents and confirms the supply before issuing. Pharmacy uses today's IST business date and whole sale units. Expired/quarantined stock, Schedule X supplies, missing profiles, insufficient stock and tax-inclusive amounts above configured MRP are blocked on the server. The generic invoice entry cannot bypass the Pharmacy review.
6. The invoice commits to the existing stock and accounts ledger. Review/print the invoice in Tax Invoices; record and allocate actual collections in Payments & Ledger. The private supply register holds the reviewed reference, original product profile and customer snapshots. Its CSV export explicitly covers the current page; use pagination to review further records. Prescription details are restricted to owner/admin/accounts roles and are not persisted in browser storage.

The software does not authenticate licences, authorize prescriptions, make dispensing decisions, select substitute medicines or certify regulatory compliance. Schedule X supply is unavailable. A qualified operator must approve the configuration and required documents before live use. Applicable recordkeeping and retention arrangements must be confirmed by the licensee; the product does not provide an automatic statutory-retention certification. See the [CDSCO Drugs Rules](https://cdsco.mohfw.gov.in/opencms/resources/UploadCDSCOWeb/2022/drug_rules/Drugs%20Rules%201945_2024%2009.pdf).

## Grocery setup and billing

Create products in their actual base units, then enter pack/barcode references, MRP where applicable and expiry for perishable goods. Pack quantity is reference information: it does not convert stock, sale quantities or prices automatically. Use separate SKUs for distinct batches or expiry dates after stock exists.

Use the Grocery desk for measured quantities (up to three decimal places in the base unit), customer-credit invoices and wholesale supplies. Use Retail Counter for its existing whole-unit paid-sale workflow and drawer controls. Both use server-side stock, expiry/quarantine and configured-MRP guards. The desk's supply register covers desk-issued reviewed invoices; other invoices remain in Tax Invoices. Allocate customer payments through Payments & Ledger. Barcode input is a searchable reference; weighing-scale hardware integration, automatic purchasing and supplier-credit settlement are not included.

## Permissions, returns and recovery

Owners/admins/inventory staff maintain profiles; owners/admins/accounts review invoices and sensitive registers. Other product roles do not acquire billing/register access through a different URL. New product categories and server product bindings preserve the existing subscription and workspace boundaries.

Return requests are bounded by the original issued quantity, use a stable request key and retain a reason. They estimate a credit for review; they do not post stock, create an accounting credit or refund money. Cancel a request or review its history from the desk. Agree a separate authorized correction/refund procedure before launch.

An unconfirmed invoice or return keeps only its request ID in browser storage. Do not enter the same supply again with a new request. Use **Retry unchanged supply** in the current session, or **Check status / cancel if unsaved** after reload. Resolution returns a committed result or tombstones an uncommitted request so a delayed retry cannot post it. Private patient/review form values are not stored locally for replay.

## Client acceptance

Reconcile one real batch receipt, one reviewed supply, its tax/MRP amounts, stock deduction and allocated payment. For grocery, additionally verify one fractional-weight sale in the intended unit. Demonstrate expiry and quarantine blocks and an uncertain-save recovery in a training workspace. Obtain approval of the printed invoice, batch records, permissions and return procedure before entering live client records.

## Release verification — 29 November 2026

Applied `20261129120000` and `20261129120100` to production project `hrxjgbupjtikokqxjzbh`; deployed the ERP and public website builds. Live Pharmacy/Grocery download links preserve their own tool identifiers and reach separate sign-in pages on a 390-pixel viewport, with no page errors or horizontal overflow. The ERP main JavaScript and website homepage match the production builds by SHA-256. The unified menu has thirteen animated industry icons.

Validation passed: 422 database contracts, a 45-table logical restore count/content comparison, 996 unit/component tests (39 existing skips), 90 ERP browser tests and 55 website browser tests. Production builds, lint and website static verification passed. Supply, patient and return fixtures were synthetic and local; no sample Pharmacy/Grocery organization was inserted into production.

Production metadata confirms the new public retail APIs and invoice entry use invoker wrappers, deny anonymous execution, and do not expose the previous private invoice implementation to authenticated clients. Four new private tables use RLS with direct client access revoked. Advisor counts are 37 informational policy-free private tables, one existing anonymous security-definer notice, 49 authenticated security-definer notices and the existing disabled leaked-password-protection warning. These are not a zero-findings security certification. See [private-table/RLS guidance](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), [anonymous execution guidance](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable), [authenticated execution guidance](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), and [password protection guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
