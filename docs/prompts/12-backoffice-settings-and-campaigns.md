# 12 · BackOffice settings and campaigns

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check the permissions, pricing, ranking, campaign, fulfillment, and finance contracts established by modules 02, 05, 06, 07, 10, and 11. Read BO-05, BO-10, BO-11, BO-13, D-11, D-13, and D-15.

## Implement

- Build permission-scoped BackOffice editing for delivery coverage and fees, free-delivery thresholds, COD eligibility and fees, commission and shop overrides, return windows, and offer ranking weights. Use the settings consumed by cart, checkout, catalog, and finance. Record effective dates and audited changes, and preserve the snapshots used by placed orders.
- Build campaign publishing and schedules on top of the Storefront campaign contract. Support the home hero, flash deals, and scheduled expiry. Use confirmed promotions or clearly marked fixtures under D-13.
- Cover reporting in its planned priority. Derive backlog, time to decision, unresolved order exceptions, and support workload from existing records. Apply the same permissions to exports and underlying records.

## Test, deploy, and hand off

- Verify that an authorized settings change affects eligible new quotes and that earlier orders retain their stored pricing. Verify campaign scheduling and expiry on the Storefront and permissions and audit history for changes and exports.
- Run **Impeccable** and **Unslop** on settings forms, campaign previews, reporting screens, and their validation states in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Verify that the deployed BackOffice shows the expected settings and campaign schedule and that the Storefront reads them correctly. Use designated test data for any write check.
- Update module 12 in [PROGRESS.md](PROGRESS.md) with settings and campaign schemas, affected consumers, audit records, and metrics or wording that still depend on product decisions.
