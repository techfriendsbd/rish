# 07 · Product detail and specifications

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check modules 04 through 06 and read SF-03, SF-07, COM-05, and the Design and quality targets.

## Implement

- Build the product detail view with media, variants, stock, vendor information, delivery estimates, returns, warranty, and verified reviews where available. Show the ranked default offer and alternate vendors using the shared offer read contract and ranking settings.
- Wire the selected offer and variant into **Add to cart**. Expose a single-item **Buy now** intent for module 08 so the buyer's cart stays intact while they check out the selected offer. Document the cart and checkout route contracts used by both actions.
- Build the specifications panel from the category template. Apply brand-verified precedence, key specs, synonyms and highlighted matches, groups and counts, and data-driven context badges. Restore the prior group state after search and send inaccurate-spec reports to the moderation workflow.

## Test, deploy, and hand off

- Verify mobile variant selection, out-of-stock behavior, alternate offer selection, add-to-cart, spec search and source labels, and report submission. Check keyboard operation and the canonical product route.
- Run **Impeccable** and **Unslop** on product detail, offer selection, spec labels and filtering, and out-of-stock states in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Open an approved product on the deployed Storefront, select an offer and variant, search its specifications, and add the item to a test cart.
- Update module 07 in [PROGRESS.md](PROGRESS.md) with product detail and spec read contracts, offer ranking rules, the single-item checkout intent, and downstream review or checkout paths still to exercise.
