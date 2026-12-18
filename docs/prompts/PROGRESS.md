# Implementation progress

**Baseline** 2026-12-18. The workspace contains the living PRD, the Auth brainstorm, planning references, and a standalone bilingual delivery estimate prototype. Implementation modules below start at **Planned**. The prototype's sample delivery data is documented in the PRD.

| Module | Status | Test and frontend review evidence | `rish.bd` release and smoke result | Handoff |
| --- | --- | --- | --- | --- |
| 00 Foundation | Complete | Five unit tests and 14 browser tests passed locally and on the release image. Impeccable and Unslop reviewed all 36 renders. | `433d2a6` deployed. All three app pages, PostgreSQL health routes, and 14 public browser checks passed. | [Setup](../../README.md) · [Release](../../deploy/README.md) · [Module 00 handoff](#2026-12-18--module-00) |
| 01 Identity and sessions | Planned | | | |
| 02 BackOffice access and audit | Planned | | | |
| 03 Vendor signup and review | Planned | | | |
| 04 Catalog and vendor offers | Planned | | | |
| 05 Cart and pricing | Planned | | | |
| 06 Storefront and search | Planned | | | |
| 07 Product detail and specifications | Planned | | | |
| 08 Checkout and order placement | Planned | | | |
| 09 SSLCommerz Sandbox | Planned | | | End-to-end sandbox verification needs a sandbox store and reachable notification endpoint. |
| 10 Fulfillment, returns, and support | Planned | | | |
| 11 Vendor earnings and reconciliation | Planned | | | Production settlement and refund terms are open under D-12 and D-15. |
| 12 BackOffice settings and campaigns | Planned | | | |
| 13 Launch verification | Planned | | | |

## Handoff entries

Add or update a short entry for the module you worked on, using real paths and results. Keep previous information that downstream modules still use.

```markdown
### YYYY-MM-DD · Module NN

- Status and scope completed
- Code, migration, and contract paths with changes downstream modules need
- Checks run, results, and any outstanding sandbox or integration verification
- Impeccable and Unslop results, fixes, and English/Bangla and Day/Night combinations verified
- Tested revision, rish.bd release ID or deployed revision, affected routes, and smoke results
- Open PRD decision IDs, blocked scenarios, and the next unfinished step
```

### 2026-12-18 · Module 00

- **App and API paths.** The Storefront is `/` in `apps/storefront/app`, the Vendor Portal is `/vendor` in `apps/vendor/app`, and BackOffice is `/backoffice` in `apps/backoffice/app`. Use `/api/health`, `/vendor/api/health`, and `/backoffice/api/health` to check PostgreSQL readiness and the deployed revision.
- **Shared contracts.** `@rish/core/shell` supplies the app shell and `@rish/core/styles.css` supplies the semantic Day and Night tokens and self-hosted Bricolage Grotesque and Noto Sans Bengali. `@rish/core/i18n` exports the catalogs and formatters for integer-poisha taka amounts, dates in the Dhaka time zone, and numbers. `@rish/core/preferences` exports the preference schemas and cookie names. The server renders `html[lang][data-theme]` from independent root-path `rish_locale` and `rish_theme` cookies. Both persist across navigation and reload. D-14 stays open. `RISH_DEFAULT_LOCALE=en` and `RISH_DEFAULT_THEME=day` are the configurable draft defaults.
- **Database and prototype.** Start local PostgreSQL and Redis with Compose. Drizzle schemas are under `packages/db/src`, configuration is in `packages/db/drizzle.config.ts`, and the SQL journal starts at `packages/db/migrations/0000_foundation.sql`. Add schema changes with `pnpm --filter @rish/db generate --name=<change>` and apply them with `pnpm migrate`. The standalone delivery estimate runs from `index.html` or with `pnpm prototype` at `http://127.0.0.1:3003`. Dhaka and Bandarban sample fees, Bandarban COD availability, and Bangla and district persistence passed. D-06 stays open.
- **Local checks.** `pnpm bootstrap`, `docker compose -p rish-foundation up -d --wait`, two runs of `pnpm migrate`, `pnpm lint`, `pnpm typecheck`, and `pnpm test` passed. The clean database had the foundation schema and one Drizzle journal entry after the repeat migration. Vitest passed 5 checks. `RISH_REVIEW_DIR=/tmp/rish-foundation-final-review pnpm test:e2e` started the dev apps and passed 14 checks. The archive build ran `pnpm build` for all three apps. The image passed `pnpm release:smoke http://localhost:18080 433d2a62098c74c86db11a104eaaa491ade82362` and `RISH_TEST_URL=http://localhost:18080 RISH_BUILD_REVISION=433d2a62098c74c86db11a104eaaa491ade82362 pnpm test:e2e` on a separate Compose database. Alternate Bangla and Night first-visit settings rendered in all three apps when set in Compose.
- **Impeccable.** Reviewed rendered shell hierarchy, type, mobile wrapping, contrast, and interaction states in English Day, English Night, Bangla Day, and Bangla Night at 360, 390, and 1440 px. Increased the preference group labels to 14 px and moved the skip-link focus indicator from the full main region to its heading. Verified the 44 px preference targets, visible keyboard focus, localized 404, and zero axe violations across the 36 renders. The built-in `impeccable detect --json` source and mobile URL passes each returned zero findings. A delayed and invalid preference submission exercised saving, localized error, and successful retry in each app. [Impeccable](https://impeccable.style/docs/)
- **Unslop.** Applied the upstream redline checklist to the same 36 renders and both preference controls. Kept the shared wordmark, grouped the controls into two labeled choices, used the accent for selection and real links, and retained specific empty-state copy for shoppers, vendors, and staff. The Bangla Storefront label was revised to describe the marketplace. Checked that the longer Bangla title, vendor description, and footer links wrapped cleanly. [Unslop](https://github.com/heydamir/unslop/)
- **Release.** Deployed tested commit `433d2a62098c74c86db11a104eaaa491ade82362` with image ID `sha256:0a1c1979fb336a46509d6e24ad1af964365549d5a4879dec239403f0a96018fc`. The release applied the migration and started PostgreSQL, HAProxy, and the three Next.js services in the `rish` Compose project under `/opt/rish`. The existing Caddy edge passed validation and reloaded the Rish host route. The previous route is backed up at `/opt/rish/rollback/Caddyfile.before-rish.O5u59y`. The public `pnpm release:smoke https://rish.bd 433d2a62098c74c86db11a104eaaa491ade82362` passed for all routes. `RISH_TEST_URL=https://rish.bd RISH_BUILD_REVISION=433d2a62098c74c86db11a104eaaa491ade82362 pnpm test:e2e` passed all 14 checks. Both BanglaCraft sites returned HTTP 200 with their expected page titles. [Release procedure](../../deploy/README.md)
- **Next module.** Module 01 can use these routes, workspace packages, and test commands. D-05 remains open for the production API Gateway, automated Git deployment pipeline, and v1 WebSocket scope. The tested manual procedure promotes the Git-tagged image to the existing VPS.

### 2026-12-18 · Shared preference controls

- Replaced the shared segmented switches with the [BanglaCraft Member Portal](https://members.banglacraft.org/) controls. The language button shows the other language as `বাংলা` or `EN`. The theme button shows the Lucide Moon in Day and Sun in Night. `packages/rish/src/PreferenceControls.tsx` still submits through the existing preference action. Both cookies remain independent and shared across `/`, `/vendor`, and `/backoffice`.
- Impeccable reviewed keyboard focus, target size, readable Bangla, the localized action labels, and layout across all 36 renders at 360, 390, and 1440 px. The changed-source detector returned zero findings. Unslop reviewed the same renders and verified that removing the segmented groups and repeated labels left the two actions recognizable in either theme.
- `pnpm lint`, `pnpm typecheck`, `pnpm test` (5 checks), and `RISH_REVIEW_DIR=/tmp/rish-selectors-review pnpm test:e2e` (14 checks) passed. The Docker image built from `29f2c80bbf610e03fe37bde056ee6710e190b640` passed local release smoke and all 14 browser checks. A touch pass on each route also verified saving, localized validation feedback, and successful retry.
- Released `29f2c80bbf610e03fe37bde056ee6710e190b640` under the normal VPS workflow. The database was already current. `pnpm release:smoke https://rish.bd 29f2c80bbf610e03fe37bde056ee6710e190b640` passed all three public pages and health endpoints. `RISH_TEST_URL=https://rish.bd RISH_BUILD_REVISION=29f2c80bbf610e03fe37bde056ee6710e190b640 pnpm test:e2e` passed all 14 checks.

### 2026-12-18 · Shared header logos

- The linked brand mark in the shared header uses the supplied transparent `logo3.PNG` in Day and `logo4.PNG` in Night, stored under `packages/rish/src/branding`. The shell uses the saved theme for its first render and serves the image at a fixed 48 px square with the accessible name Rish.
- Impeccable and Unslop reviewed the three headers in English and Bangla with both themes at 360, 390, and 1440 px. The black and white marks contrast with their intended backgrounds, fit beside both language lengths, and leave the preference controls easy to reach. The changed-source detector returned zero findings.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (5 checks), and `RISH_REVIEW_DIR=/tmp/rish-logo-release-review pnpm test:e2e` (14 checks) passed. The tests verify the link, theme-specific image source, successful image loading, and persistence after switching and reloading.
- Released `ba124b7a4df4812301b0967478525f45ee9331e6` with image ID `sha256:ba853914736f62a7bf682642aae74c479783a371de9c8fa40a1d713125c1f768`. The same image passed local and public `pnpm release:smoke` and all 14 browser checks on `/`, `/vendor`, and `/backoffice`. Both theme images loaded with JavaScript disabled in the local release check. The VPS database was already current.
