# 08 · Checkout and order placement

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check modules 01, 05, and 07 and read AUTH-06, SF-05, COM-01 through COM-04, COM-06, D-10, and D-11.

## Implement

- Build mobile Address, Delivery, and Payment steps and the desktop checkout. Collect the Bangladesh delivery address and delivery phone number. For guests, validate email format inline on the Address step and preserve the cart when the field needs correction. Accept the **Buy now** single-item intent as well as the saved cart.
- Reuse server pricing to issue a quote and refresh it when delivery or payment inputs change. Show one delivery estimate per shop and the reason a delivery speed or payment method is unavailable. Reconfirm changed or expired quotes before placement.
- In one transaction, reserve inventory and create the parent order and each shop's sub-order with the required price and address snapshots. Make placement safe to retry. Place COD orders through the COD path and create pending online payment attempts through the contract consumed by module 09. Release expired unpaid stock holds using the draft policy in COM-06.

## Test, deploy, and hand off

- Exercise a guest and a signed-in purchase, multi-shop COD, a stale quote, simultaneous retries, stock contention, and hold expiry. Verify that **Buy now** creates a single-item checkout while the cart retains its previous items.
- Run **Impeccable** and **Unslop** on the checkout steps, guest email errors, order totals, and changed quotes in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Verify guest email validation, quote refresh, and the shop-level order breakdown using designated test data for any placed order.
- Update module 08 in [PROGRESS.md](PROGRESS.md) with quote expiry, idempotency and reservation behavior, order and sub-order schema paths, and the pending payment contract for module 09.
