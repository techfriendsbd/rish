# 05 · Cart and pricing

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check modules 01 and 04 and read SF-04, COM-02, COM-03, COM-04, D-06, D-11, D-13, and D-15.

## Implement

- Implement cart storage for account and guest sessions. Group items by shop, preserve the guest cart for 30 days, and merge the same offer at sign-in using the larger quantity capped at available stock. Return clear price, stock, and availability changes and show the buyer what was added during the merge.
- Build one server pricing contract for cart and checkout. Compute per-shop shipping eligibility and fees, COD, voucher eligibility and allocation, promotion caps, and rounding in integer poisha. Use configurable draft fixtures for fees and thresholds pending D-11, D-13, and D-15. Keep sample estimator data separate from checkout inputs.
- Expose the shared cart count, item mutations, pricing breakdown, and availability warnings used by the Storefront shell and product page. Use the same pricing inputs when checkout requests a fresh quote.

## Test, deploy, and hand off

- Test duplicate offer merge, stock limits, price changes, delivery thresholds, and voucher scope. Verify the PRD's three-shop example, with ৳5,150 standard, ৳5,250 eligible Express, and ৳5,170 standard with COD under the draft defaults.
- Run **Impeccable** and **Unslop** on cart groups, localized price breakdowns, quantity changes, and voucher or stock errors in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Exercise cart updates from a test session and verify the server-returned shop groups, fees, and totals on the deployed routes.
- Update module 05 in [PROGRESS.md](PROGRESS.md) with cart and pricing contracts, settings keys, test data, rounding behavior, and any draft assumptions that checkout and reconciliation must carry forward.
