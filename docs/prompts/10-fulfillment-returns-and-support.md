# 10 · Fulfillment, returns, and support

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check modules 02, 03, 08, and 09 and read SF-06, MP-04, BO-07, BO-08, BO-14, COM-07, D-09, D-10, and D-12.

## Implement

- Build the buyer's order and parcel timeline with courier tracking. Use existing account and guest-session access checks, and follow D-10 for order recovery in a new guest session. Connect localized English and Bangla order-status notifications through the provider contract used for fulfillment updates.
- Let vendors confirm, pack, and ship their own sub-orders and handle returns. Support the courier adapter or manual tracking path described by MP-04. Store state changes and timing per parcel. Use the return window and cancellation rules in SF-06 and COM-07.
- Give authorized BackOffice staff order lookup, parcel exceptions, and support case history. Apply D-09 to cancellations and refunds, and publish auditable state changes for module 11. Let buyers review verified purchases after delivery. Add disputes and chat when their planned priority is in scope.

## Test, deploy, and hand off

- Exercise a multi-shop order through independent parcel timelines. Verify cross-shop access restrictions, manual tracking, cancellation before shipment, eligible and ineligible returns, verified-purchase review eligibility, and an audited support action.
- Run **Impeccable** and **Unslop** on parcel timelines, vendor fulfillment, returns, order updates, and support cases in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Smoke-test the deployed parcel timeline and vendor and BackOffice access using a designated test order for any status change or return.
- Update module 10 in [PROGRESS.md](PROGRESS.md) with parcel states, courier interfaces, return events, review eligibility, and open decisions affecting buyer recovery or refund ownership.
