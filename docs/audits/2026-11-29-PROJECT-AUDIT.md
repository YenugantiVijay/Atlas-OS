# Atlas OS project audit — 29 November 2026

This is an engineering audit and remediation record, not a GST filing approval or a guarantee that no defects remain. Scope: current ERP, school, staff, industry workspaces, public website, production database configuration and local recovery tooling. Production project: `hrxjgbupjtikokqxjzbh`. Production checks are read-only until the tested migration is released. Synthetic transaction tests use a dedicated loopback PostgreSQL 19 cluster on port 55440 and disposable databases. No synthetic client transactions were written to production.

## Findings and remediation

### FIN-01 — Unsafe large financial values and discount arithmetic

Confirmed: finite inputs could exceed JavaScript's safe integer-paise range; cumulative document-discount multiplication could lose precision before rounding. The shared engine now rejects unsafe results and uses BigInt for cumulative discount allocation. The line calculation now uses the same rounded two-decimal unit price it returns for persistence. Regression cases cover overflow, aggregate overflow, half-paise rates and large mixed-tax documents.

### GST-01 — Unconfirmed place of supply used for e-way bill splits

Confirmed: the helper inferred jurisdiction from the current customer GSTIN or supplier GSTIN. It now requires a saved invoice jurisdiction, verifies supplier/recipient workspace identity and rejects mismatched seller states. Invoice display also uses the confirmed invoice jurisdiction; it no longer labels an address or GST registration as the established place of supply.

### GST-02 — E-way bill taxable value used the gross invoice value

Confirmed against NIC's API field definitions: `totalValue` is the taxable value and `totInvValue` is the tax-inclusive invoice value. The draft now keeps them separate and requires header reconciliation. This remains a partial preparation helper, not a government submission or EWB number.

### GST-03 — Calendar date normalization and age checks

Confirmed: local-time Date getters could shift an ISO invoice date in a browser west of UTC, and JavaScript could normalize impossible calendar dates. Strict calendar validation and string formatting now preserve the document date. E-way bill source checks reject future documents and documents older than 180 days. Tally/BUSY export rejects impossible dates.

### GST-04 — Multi-line odd-paise split disagreed with document-level allocations

Confirmed: splitting every odd-paise line independently could produce a different central/regional total from Tally's document split. Cumulative central-tax allocation now preserves the document-level floor/remainder policy across lines. New tests compare line and header components. These are deterministic derived allocations, not stored government-assessed tax component ledgers. The configured rate and actual supply classification still require review.

### INV-01 — Mutable party identities on issued invoices

Confirmed: historical invoice display used the current organization/customer profile. New issued invoices now capture server-generated seller/buyer identity snapshots, and a trigger prevents changes after issuance. Customer and supplier profile edits leave these snapshots unchanged. GST jurisdiction confirmation uses the captured seller GSTIN. Client-supplied draft snapshots are discarded. Existing invoices are not retroactively assigned invented historical identities; the UI labels records without snapshots. Production had zero invoices during the baseline check.

### EXP-01 — Seller mismatch in Tally export

Confirmed: a confirmed invoice seller state could conflict with an edited current supplier GSTIN. Export now uses the captured supplier identity when available and rejects invalid or mismatched jurisdiction. Buyer identity uses the snapshot where available. Export remains a review-required accounting import draft.

### SEC-01 — Unnecessary SECURITY DEFINER on the MFA hook

The pre-request MFA hook reads only JWT helper values. Its definer privilege is unnecessary. The migration makes it SECURITY INVOKER while retaining the same role grants and AAL2 behavior. Anonymous invocation of this hook itself does not grant access to business data. Cross-tenant, role and MFA denial tests remain required release gates.

### DB-01 — Duplicate invoice-allocation index

Production had two independent identical `(invoice_id)` indexes on payment allocations. The migration removes the redundant index and retains the other. No unique constraint or foreign key is removed.

### REC-01 — Incomplete legacy backup utility

Confirmed: the old script exported a hardcoded subset of staging tables, lacked a consistent whole-database snapshot and silently skipped conflicting restored rows. It is now retired with an explicit failure message. The replacement requires an explicit project, exports a consistent custom-format PostgreSQL archive, encrypts it with AES-256-GCM, records checksums and verifies decryption. Keys must live outside the archive folder. Native PostgreSQL clients avoid a dependency on Docker. Optional session-pooler metadata must match the selected project. Credentials are neither printed nor written to the manifest. Wrong keys, corrupted archives and unsafe paths have regression tests.

### REC-02 — Narrow restore comparison

The existing full logical dump/restore test compared only 45 selected tables. It now discovers and compares all application/auth/storage tables in the disposable fixture. The latest successful run compared 101 tables by count and row checksum and rechecked owner MFA after restoration. A synthetic restore is separate from restoring a production backup into a compatible hosted environment.

## Verified controls

- The database suite exercises receipt/reconciliation arithmetic, cash versus UPI, partial collections, duplicate/replayed requests, concurrent stock confirmation and insufficient-stock rollback.
- Invoice and payment lifecycle tests reject unauthorized writes, cross-customer allocation and overpayment, and preserve issued records.
- School tests cover explicit student attendance, fee concessions/refunds, staff IDs/roles, leave, timetable publication and linked parent/student visibility.
- Pharmacy/Grocery tests cover batch identity, expiry/MRP checks, restricted supply review and invoice/stock rollback. Schedule X supply remains disabled; Atlas does not authenticate prescriptions or licences.
- Production has RLS enabled on every application table. Anonymous SELECT grants on some legacy tables are still constrained by RLS; direct API denials and restricted-role tests are the actual control, not the absence of grants alone.
- Private RPC-owned tables intentionally use revoked direct grants and RLS without client policies. Adding broad policies to silence informational lints would weaken the design.
- Service-worker tests verify that business API responses are not added to public offline caches. Demo/local storage is not a backup of a cloud workspace.
- Root production dependency audit reported zero vulnerabilities during this run. Website dependency/build/browser results are recorded separately before release.

## Production and feature limits that code tests do not erase

1. The production backup API returned `backups: []`, `pitr_enabled: false`, `walg_enabled: true`. Provider WAL capability is not proof of an available recovery point. The user explicitly chose local preparation; no paid recovery option or external storage was enabled. The final local archive was exported and integrity-checked. A restore of that actual production archive into an isolated compatible environment is still required. Local-only backups do not protect against loss of this computer.
2. Storage contains no buckets during the baseline inspection. Database archives do not contain Storage object bytes. Any future uploads need an independent object-backup and restore procedure.
3. Leaked-password protection is disabled in the managed Auth configuration. Do not silently change unrelated authentication settings or purchase a plan. Confirm provider support and enable it as a distinct production configuration action. Existing MFA/role controls remain active.
4. The application does not register IRNs, generate official EWB numbers, file returns, establish GST registration status, compute all special place-of-supply cases or certify a customer's tax classification. Applicable businesses must use the government/provider workflow. Threshold/readiness helpers are not legal applicability decisions.
5. The currently implemented financial ledger covers stock, invoices, receipts, payment allocations and receivables. A complete general ledger, all purchase-side statutory/ITC ledgers, and every credit/debit-note workflow must not be represented as available merely because Tally/BUSY export exists.
6. Production contained zero invoices at the baseline. The reconciliation evidence is from synthetic real-database transactions; it is not reconciliation of the client's actual balances. Eight-stall physical cash/stock balances and school fee examples are still needed for handover acceptance.
7. Performance advisors include 64 missing foreign-key covering indexes, 64 initialization-plan warnings, three overlapping-policy warnings and informational unused indexes. These are not all correctness/security defects. Existing restore/auth and load tests are the release gates; index changes require a demonstrated query workload. No blanket index deletion or permission broadening was applied.

## Retention and recovery operating requirements

GST record retention is generally 72 months from the due date for the relevant annual return, with longer preservation for covered proceedings. This is not 72 months from invoice creation. Issued records are protected from ordinary deletion, but that is not an independent disaster-recovery service. Do not introduce automatic financial deletion; retain records and associated identity snapshots, audit history and correction records together. Agree actual legal holds, archive custody and restore access before client launch.

Keep the backup key in a separate secured location, retain more than one dated archive, verify integrity after copying, and rehearse restoring into an isolated compatible environment. A provider's short backup retention is not statutory record retention. Recovery time and acceptable data loss need a business decision and measured drills.

## Primary references checked

- CGST Act, Section 36: https://www.indiacode.nic.in/bitstream/123456789/15689/5/A2017-12.pdf
- CGST Rules, tax invoices and accounts/records: https://taxinformation.cbic.gov.in/
- NIC EWB API value definitions: https://docs.ewaybillgst.gov.in/apidocs/version1.03/generate-eway-bill.html
- NIC 180-day document validation: https://docs.ewaybillgst.gov.in/apidocs/downloads/Additional_Validations_20241217.pdf
- NIC current FAQ: https://docs.ewaybillgst.gov.in/html/faq_new.html
- Supabase backups and object exclusions: https://supabase.com/docs/guides/platform/backups
- Supabase database security diagnostics: https://supabase.com/docs/guides/database/database-linter

## Release evidence

Completed locally: 1,005 Vitest tests passed; 39 legacy/opt-in cases skipped across two files. These skips are not counted as successful tests. The separate real-PostgreSQL suite executed all 428 contracts successfully, including migration install/upgrade, concurrency, reconciliation and a 101-table restore with MFA verification. All 91 ERP browser tests and 56 website browser tests passed. Eight script tests passed, covering backup stream/integrity/parser checks and service-worker isolation. Lint, type checking, repository hygiene, ERP/website builds and both production dependency audits passed; both dependency audits reported zero vulnerabilities.

Initial direct/session-pooler exports exceeded the short diagnostic deadline. The longer final application/identity export completed via the project-validated session pooler. Its encrypted archive and manifest are at C:/Users/VIJAY/Documents/Codex/2026-11-26/ch/outputs/atlas-backup-20261129-v6/. The encryption key is stored separately and is not included in the report or repository. The final exporter encrypts stdout directly, keeping plaintext archive bytes off disk. Decryption/checksums succeeded; PostgreSQL pg_restore also read all 1,914 archive objects from the decrypted stream. This is archive readability evidence, not a full production restore. Failed earlier directories lack valid manifests and are not recovery points.

Automatic approval review blocked a plaintext-dump diagnostic; it was not run. It also blocked replacing the backup-key directory's inherited ACL, citing the risk of removing administrator/recovery access. Read-only inspection found inherited Everyone/Users read rules. The user then explicitly approved restricted permissions retaining their account, SYSTEM and Administrators. Those permissions were applied and verified on both the folder and the key file, with no broad-group grants remaining. Archive decryption/checksums passed again after the permission change. Administrator/SYSTEM recovery access was preserved.

The production migration and ERP release are deployed. All 91 repository migrations match production. Read-only checks confirmed both identity snapshot columns, the invoker MFA hook, the retained allocation index and zero application tables without RLS. The anonymous-definer and duplicate-index warnings are resolved; 48 authenticated definer APIs and 37 intentionally RPC-only/no-policy tables remain under the tested access model. Leaked-password protection remains disabled.

The final live build matches the tested local build, serves nosniff/frame-denial headers and opens the mobile Stationery login without JavaScript errors or overflow. Anonymous invoice/customer reads returned zero rows; staff and payment reads were denied. These empty-production checks complement the populated synthetic cross-tenant tests; they cannot substitute for those tests.

The reusable seeded oracle compares 10,000 lines with PostgreSQL NUMERIC across 50,000 monetary fields, and checks 1,000 document allocations. It is now part of the database acceptance suite. The last focused money, GST, export and invoice-presentation run passed all 78 cases; the final aggregate-total precision regression passed with the 43-case money suite.
