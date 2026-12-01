# Flower Business ERP

Flower Business is an independently bound trading product (`flowers`, category `flower_trade`). It appears in the website industry menu, solution/workspace pages, demo enquiry form, customer account product selection and client guide.

The Flower Desk reuses the established receiving, inventory, invoice and collection system. Create one SKU per physical flower lot and actual selling unit: Nos for stems or ready-made bouquets, Bundles for bunches and Kg for measured loose flowers. Save a lot reference, mandatory sale cutoff date and storage instructions before receiving stock. Pack quantities are references, not unit conversions.

Flower profiles always require perishable control. The server rejects sales on or after the entered cutoff and blocks quarantined stock through both reviewed and generic invoice paths. Lot identity cannot change after stock movements. Counted units must be whole quantities; measured loose-flower invoices support three decimal places. Operators must configure and review the applicable product tax rather than assume all flowers or arrangements share one treatment.

The shared system supplies quotations, supplier receipts, invoices, customer collections, ledger balances and payroll according to the subscribed edition and user role. Website accounts do not provision product access. Flower enquiries and optional activity records are supported without granting memberships or subscriptions.

## Limits

- Existing stock-count approvals support whole units. Fractional loose-flower wastage needs manual reconciliation; no automatic wastage accounting is claimed.
- No bouquet recipe/component consumption, automatic stem-to-bunch conversion, delivery routing, cold-room integration or freshness sensing.
- Entered sale cutoff dates do not replace inspection of physical flower quality.
- This change adds no bank transfers, automatic tax filing or government integrations.

## Validation

- 499 isolated native database contracts passed, including eight new flower scenarios: binding/roles/tenants; required freshness profiles; idempotent issuance; expiry/quarantine and generic-invoice bypass prevention; immutable lot identity; counted-versus-measured quantities; insufficient-stock rollback; customer enquiry/activity integration.
- 16 targeted retail UI/product-entry tests passed.
- ERP production build, TypeScript, lint and repository credential scan passed.
- Website build and verification passed. Three browser checks passed for desktop menu layout, mobile drawer and Flower menu/workspace/industry/mobile flow.

Migrations must run in order: `20261201073042_flower_business_category.sql` then `20261201073047_flower_business_workspace.sql`. They have been tested locally; hosted databases and production Hosting have not been changed for this feature.
