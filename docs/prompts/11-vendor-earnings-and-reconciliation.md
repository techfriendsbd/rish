# 11 · Vendor earnings and reconciliation

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check modules 09 and 10 and read MP-05, BO-09, COM-01, COM-04, COM-07, D-09, D-12, and D-15.

## Implement

- Build the Vendor Portal earnings view from payment, sub-order, and return records. Show gross sales, commission, fees, held amounts, eligible balance, schedule, and payout history for the authorized shop. Use integer poisha and the actual checkout allocations.
- Build BackOffice reconciliation for recorded online confirmations, refunds, COD collections, and shop balances. Show unmatched items and retain references to the source order, parcel, and provider record. Reuse the shared permission and audit contracts for refunds and adjustments.
- Build the weekly payout preparation and export flow using configurable draft policy. Resolve production disbursement, refund channels, and settlement rules through D-12. Use D-15 for parcel allocation on partial returns and COD remittances. Record unresolved cases in fixtures and reconciliation review before any production payout is enabled.

## Test, deploy, and hand off

- Verify that delivery and return windows apply per parcel, partial returns affect the correct shop balance, and a repeated payment, adjustment, or payout preparation keeps totals consistent. Reconcile a multi-shop fixture from order through gross, commission, fees, refunds, and net payout.
- Run **Impeccable** and **Unslop** on vendor earnings and the BackOffice reconciliation tables, statuses, and exception states in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Open earnings and reconciliation for designated test records or in read-only mode. Verify that payment and return totals match the source parcels.
- Update module 11 in [PROGRESS.md](PROGRESS.md) with finance record and export paths, calculation and eligibility rules, provider coverage, and D-12 and D-15 cases awaiting confirmation.
