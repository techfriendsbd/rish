# 00 · Foundation

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Start with UX-01 through UX-03, Technical direction, Design and quality targets, and D-05, D-06, and D-14.

## Implement

- Inspect the workspace, installed tooling, and existing delivery prototype. Establish the Next.js and TypeScript workspace for the Customer Storefront, Vendor Portal, and BackOffice using the repository's conventions where available.
- Set up English and Bangla locale catalogs, Day and Night semantic tokens, and accessible app shells with independent language and theme switches. Persist both preferences across navigation and reload. Provide shared locale formatting and readable Bangla font coverage. Keep first-visit defaults configurable under D-14.
- Give the Postgres and Drizzle migrations, Zod validation, and shared test tooling clear homes. Add local Docker Compose services needed by the first modules and configuration examples with placeholder values.
- Establish repeatable bootstrap, migrate, lint, typecheck, and test commands. Record the gateway and deployment choices in D-05 as open where the PRD leaves them open. Keep the standalone delivery prototype runnable while storefront integration is pending under D-06.
- Establish or reuse the release workflow for `rish.bd` using the project's authorized hosting. Confirm the app and API route mapping, build and migration commands, and how the deployed revision can be identified. Use those details for the module's first deployment.

## Test, deploy, and hand off

- From documented local setup, start the app entry points, load their shells, and run a database migration on a clean local test database. Check mobile and desktop widths, all four language and theme combinations, language and theme switches, and preference persistence in each app shell. Record exact commands and results.
- Run **Impeccable** and **Unslop** on all three app shells and the language and theme controls in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Verify the configured app entry points, service health, and the expected build on the deployed host.
- Update module 00 in [PROGRESS.md](PROGRESS.md) with app paths, package and migration commands, shared UI, locale, theme, and preference contracts, the prototype entry point, and the release procedure and test routes that later modules can reuse.
