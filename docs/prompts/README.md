# Rish implementation prompts

Open a new task with access to this repository and give it the path to one prompt. Begin with [00 Foundation](00-foundation.md) for a fresh setup. When resuming, use [PROGRESS.md](PROGRESS.md) to choose the next unfinished module and check its prerequisites.

```text
Implement docs/prompts/00-foundation.md in this repository, run its tests, deploy the tested revision to rish.bd, and verify it there. Follow the shared context and record the release evidence in docs/prompts/PROGRESS.md.
```

Every module rereads the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) at the start. The PRD carries product decisions. The progress log carries implementation facts and verification results across sessions. Update the log before handing off, including when work stops partway through a module.

Each module is complete after its Impeccable and Unslop reviews, tests, deployment to `rish.bd`, and post-deployment smoke checks. Review affected screens in English and Bangla and in Day and Night themes. Record review findings, test commands and results, the deployed revision or release ID, and the verified route and outcome in the progress log. Follow the [frontend review](CONTEXT.md#frontend-review) and [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd).

| Module | Prompt | Upstream work |
| --- | --- | --- |
| 00 | [Foundation](00-foundation.md) | Current workspace and delivery prototype |
| 01 | [Identity and sessions](01-identity-and-sessions.md) | 00 |
| 02 | [BackOffice access and audit](02-backoffice-access-and-audit.md) | 01 |
| 03 | [Vendor signup and review](03-vendor-signup-and-review.md) | 01, 02 |
| 04 | [Catalog and vendor offers](04-catalog-and-vendor-offers.md) | 02, 03 |
| 05 | [Cart and pricing](05-cart-and-pricing.md) | 01, 04 |
| 06 | [Storefront and search](06-storefront-and-search.md) | 04, 05 |
| 07 | [Product detail and specifications](07-product-detail-and-specifications.md) | 04, 05, 06 |
| 08 | [Checkout and order placement](08-checkout-and-order-placement.md) | 01, 05, 07 |
| 09 | [SSLCommerz Sandbox](09-sslcommerz-sandbox.md) | 08 |
| 10 | [Fulfillment, returns, and support](10-fulfillment-returns-and-support.md) | 02, 03, 08, 09 |
| 11 | [Vendor earnings and reconciliation](11-vendor-earnings-and-reconciliation.md) | 09, 10 |
| 12 | [BackOffice settings and campaigns](12-backoffice-settings-and-campaigns.md) | 02, 05, 06, 07, 10, 11 |
| 13 | [Launch verification](13-launch-verification.md) | 00–12 |

The order reflects implementation dependencies. For example, cart pricing supplies totals to checkout, checkout supplies payment attempts to the gateway adapter, and validated gateway events supply payment records to reconciliation. For a targeted change, rerun the relevant module prompt and its affected scenarios.
