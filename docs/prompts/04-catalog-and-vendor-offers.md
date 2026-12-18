# 04 · Catalog and vendor offers

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check modules 02 and 03 and read MP-03, BO-06, BO-12, SF-07, COM-05, and D-08.

## Implement

- Model categories, brands, catalog products and variants, and each shop's offers, prices, and stock. Let an approved vendor list a product or attach an offer to an existing product. Validate category-specific fields and scope all mutations to the approved shop.
- Build BackOffice category and specification template management. Support typed fields, units, key specs, synonyms, and context rules. Keep brand-verified and vendor-listed data distinct in the read contract so the product page can apply the PRD precedence rules.
- Build moderation actions and history for listings and reported specifications. Use existing staff permissions and audit logging. Follow D-08 for the effects of suspension on live listings, orders, and workspace access.

## Test, deploy, and hand off

- Verify that two shops can offer the same product with separate price and inventory. Exercise invalid template fields, cross-shop writes, moderation transitions, and the resulting public catalog visibility.
- Run **Impeccable** and **Unslop** on vendor listing forms, specification templates, and BackOffice moderation screens in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Verify that approved catalog data is visible and that vendor offer and moderation permissions work on designated test records.
- Update module 04 in [PROGRESS.md](PROGRESS.md) with product, variant, offer, inventory, and specification schema paths, public read contracts, and any D-08 behavior still open.
