# Flowers & Nursery workspaces

The website industry menu now groups Flower Business and Plant Nursery & Garden Centre under **Flowers & Nursery**, linking to `/flowers-nursery/`. The chooser opens the existing flower workspace or the new nursery workspace. Existing flower customers retain their product identifier, records and mandatory freshness controls. The nursery product (`nursery`, category `nursery_trade`) has its own product-bound workspace and access checks.

## Nursery workflow

1. Create separate SKUs for plant species/common name, variety, pot specification and selling unit. Use Nos for individual plants, Packs/Bundles for counted packs, and a measured unit such as Kg for bulk media.
2. Save a nursery stock profile. Living plants require species/common name, pot specification and a manually selected growth stage. Variety and care notes are optional. Seeds, growing media and garden supplies have separate stock classifications.
3. Living plants have no forced expiry. Optional expiry controls require a date and lot reference; any recorded expiry is enforced before billing. Hold unhealthy plants with a reason to block supply.
4. Receive verified supplier quantities using the existing receiving workflow. Stock identity cannot be overwritten after movements; changes to species, variety or pot specification need a distinct SKU. Manual stage/care updates remain revision-controlled and audited.
5. Review quotations, invoices and collections using the shared accounting engine. Product tax must be configured and reviewed; no blanket tax treatment is assumed for all nursery supplies.
6. Review whole-unit stock-count differences for plant losses before approval. Fractional stock-count/mortality approval is not implemented.

Catalogue search includes species/common name, variety, pot specification and growth stage. Whole counted selling units reject fractional sales. Measured supplies support three decimal places. Existing retry protection, negative-stock safeguards, user roles, subscription checks and invoice snapshots remain in force.

## Boundaries

This is plant trading/inventory with manual growth records. It does not implement propagation production, automatic growth or watering schedules, irrigation controls, repotting transfers, bouquet recipes, automatic unit conversion, fractional mortality approval or pesticide compliance workflows. Physical plant health must be reviewed by the operator. Shared accounting does not mean a website account automatically activates both workspace products.

The owner console lists both workspaces, while the marketing dropdown shows one umbrella card. The industry badge counts the underlying supported workspace options.

## Release

Apply migrations in order: `20261201090123_nursery_business_category.sql`, then `20261201090136_nursery_business_workspace.sql`. Existing migrations must already be applied. No hosted schema, live client data or production Hosting was changed while implementing this feature. Build and review the public ERP and website after migration deployment; never publish the private owner build.

Validation includes isolated database checks for tenant/product separation, living plants without expiry, dated supplies, held-stock and generic-invoice bypass prevention, exact quantities, idempotency, stock identity, manual growth edits, catalogue search and customer enquiries without activation. Existing flower and other ERP contracts are included in the same regression run.
