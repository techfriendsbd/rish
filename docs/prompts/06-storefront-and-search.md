# 06 · Storefront and search

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check modules 04 and 05 and read SF-01, SF-02, BO-13, D-13, and D-14.

## Implement

- Build Storefront navigation, cart count, category shortcuts, home campaign and flash-deal content, and recommendations using shared app tokens and English and Bangla locale messages. Expose the language and Day/Night switches through the Storefront shell. Read active campaign windows and use the server schedule for expiry. Preserve a clear no-campaign state and share the campaign read contract with module 12.
- Implement category browsing, autocomplete, typo tolerance, synonyms, filters, sorting, and pagination using the approved public catalog data. Put query, filters, sort, and page in the URL. Use a mobile filter panel and incremental mobile results, with a desktop sidebar and numbered pages.
- Surface approved offers, delivery information, verified-vendor status, and alternate-offer pricing when available. Use shared pricing or eligibility inputs where the card makes a delivery claim. Build loading, no-results, and retry states.

## Test, deploy, and hand off

- Verify that a shared URL reproduces results, removing a filter preserves other filters, an expired campaign disappears, and mobile and desktop navigation work with the same data. Check keyboard focus, mobile overflow, and usable empty and error states.
- Run **Impeccable** and **Unslop** on the Storefront home, product cards, search filters, and empty results in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Check the deployed home and search routes at mobile and desktop widths. Confirm that a filtered search URL reloads with the same filters and results.
- Update module 06 in [PROGRESS.md](PROGRESS.md) with routes, query contract, index or search adapter, campaign read path, and any open first-visit or campaign decisions.
