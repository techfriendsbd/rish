# 13 · Launch verification

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Review each earlier module's handoff, the PRD acceptance criteria, UX-01 through UX-03, Design and quality targets, Technical direction, and all open decisions with launch impact.

## Implement and verify

- Run the storefront critical path at mobile and desktop sizes, including account or guest checkout, cart merge, multiple shops, COD, and the SSLCommerz Sandbox success and failure paths. Run vendor email verification, profile and document uploads, BackOffice review, approval, catalog moderation, fulfillment, return, and payout reconciliation. Record exactly which checks use fixtures and which use a provider sandbox.
- Validate accessibility, responsive layout, installability, and product and category SEO. Verify English Day, English Night, Bangla Day, and Bangla Night across all three apps, including localization of transaction notices, Bangla text expansion, focus and contrast, and preference persistence. Measure the performance targets in the PRD and report the test environment and result. Exercise privacy requirements, cross-shop access, vendor document controls, and buyer account deletion through the normal entry points.
- Verify fresh setup, migrations, configuration, and the agreed deployment path. Check monitoring for payment and checkout failures and trace the PRD's conversion, delivery, COD, return, and dispute measures to the implemented data. Resolve defects within scope and record product or provider decisions separately from defects.

## Test, deploy, and hand off

- Run **Impeccable** and **Unslop** on the critical Storefront, Vendor Portal, and BackOffice flows and the error states they encounter in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Run post-deployment smoke tests for the Storefront, Vendor Portal, BackOffice, checkout, and controlled sandbox payment path. Confirm the deployed revision and check service health and error monitoring.
- Update module 13 in [PROGRESS.md](PROGRESS.md) with the scenarios passed, commands and measured results, failures fixed, and outstanding acceptance criteria. Tie any unresolved launch question to its PRD decision ID and the affected workflow. Use the verified results when reporting release readiness.
