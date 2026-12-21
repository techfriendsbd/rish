# Rish

Rish is a multi-vendor marketplace for Bangladesh. The [PRD](prd.md) carries product decisions and the [progress log](docs/prompts/PROGRESS.md) records completed modules and releases.

## Local development

Use Node 22.18+ (Node 24 matches the release image), pnpm 10.33.0, and Docker Compose.

```sh
cp .env.example .env
pnpm bootstrap
docker compose up -d --wait
pnpm migrate
pnpm dev
```

Open the apps on the same origin. The development Storefront forwards the Vendor Portal and BackOffice prefixes to their Next.js processes on ports 3001 and 3002.

| App | Local path at `http://localhost:3000` | Postgres readiness and revision |
| --- | --- | --- |
| Customer Storefront | `/` | `/api/health` |
| Vendor Portal | `/vendor` | `/vendor/api/health` |
| BackOffice | `/backoffice` | `/backoffice/api/health` |

Use `pnpm prototype` for the standalone delivery estimator at `http://127.0.0.1:3003`. Its files also work from the root `index.html`.

## Checks and shared code

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

Playwright starts the development apps when needed. Start and migrate PostgreSQL before running it. Set `RISH_TEST_URL` and `RISH_BUILD_REVISION` to test an already-running release. Set `RISH_REVIEW_DIR` to save screenshots.

- App Router routes live in `apps/{storefront,vendor,backoffice}/app`. Vendor and BackOffice have a Next.js base path. For links between separate apps, use the public paths shown above.
- `@rish/core/i18n` exports the English and Bangla catalogs, locale validation, and taka, number, and Dhaka-time date formatting. Pass integer poisha to `formatTaka`.
- `@rish/core/shell` and `@rish/core/styles.css` provide the shell, self-hosted fonts, and semantic tokens. The shell reads independent `rish_locale` and `rish_theme` cookies across the domain, and renders the matching `html[lang][data-theme]` on the server. With no valid cookie, the app uses `RISH_DEFAULT_LOCALE` and `RISH_DEFAULT_THEME` from the server environment, with draft fallbacks of `en` and `day`.
- Add service-owned Drizzle schemas under `packages/db/src`. Export the schema entries through `schema.ts` and run `pnpm --filter @rish/db generate --name=<change>`. Commit the generated SQL and metadata. Run `pnpm migrate` to apply migrations from the journal.
- [Release procedure](deploy/README.md)

## Local identity testing

Run `pnpm migrate`, then start `pnpm dev` with a local `RISH_AUTH_SECRET` from `openssl rand -hex 32` and `RISH_AUTH_EMAIL_MODE=development` in `.env`. Open `/sign-in` for Storefront or `/vendor/verify-email` for the Vendor Portal. The development code appears in the verification form. Use `RISH_IDENTITY_DEV_TEST=1 pnpm test:e2e` for the development email matrix and mock Google checks. The mock Google browser check needs dummy `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `RISH_AUTH_ORIGIN=http://localhost:3000`. See the [release provider settings](deploy/README.md#identity-providers) for SMTP and actual Google configuration.

## BackOffice access

Set a local-only `RISH_BACKOFFICE_SECRET` (generate it with `openssl rand -hex 32`) and `RISH_BACKOFFICE_ORIGIN=http://localhost:3000` in `.env`. Run the migrations and start the apps. The host-only command `pnpm backoffice:bootstrap` creates the designated superadmin and prints a private, randomly generated 12-character password. Sign in with the password and the email verification code. The signed-in superadmin can manage staff at `/backoffice/staff` and view access history at `/backoffice/audit`.

Staff activate their accounts with their private invitation and set an 8-character password. Every sign-in requires the password and a six-digit email verification code. In development email mode, the administrator sees labeled invitation links and users see labeled verification codes only under `next dev`. Use a disposable local database for `RISH_BACKOFFICE_TEST=1 pnpm test:e2e`, which exercises activation, password and OTP sign-in, permissions and access revocation. Production activation and recovery use the [host operator procedure](deploy/README.md#backoffice-activation-and-recovery).
