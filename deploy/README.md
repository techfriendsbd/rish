# Release to rish.bd

Rish runs on the shared Contabo VPS in Docker Compose project `rish` under `/opt/rish`. The existing Caddy container terminates HTTPS for the shared host. The `rish.bd` block forwards to `rish-router:8080` on the shared Docker network. HAProxy sends requests with their full paths and original host headers to the owning service.

| Public path on `https://rish.bd` | Target |
| --- | --- |
| `/vendor` and `/vendor/*` | Vendor Portal, port 3001 |
| `/backoffice` and `/backoffice/*` | BackOffice, port 3002 |
| `/` and other paths | Customer Storefront, port 3000 |

The API routes are `/api/health`, `/vendor/api/health`, and `/backoffice/api/health`. Each route checks PostgreSQL for the foundation and identity schemas, and the BackOffice route also checks its audit schema and responds with the app ID and Git revision. A missing migration or database connection returns HTTP 503. Docker also labels the release image with that Git revision.

## Build and verify

Run the [workspace checks](../README.md#checks-and-shared-code) from a clean checkout and confirm the revision is on GitHub. Build the image on the Linux architecture used by the VPS.

```sh
revision=$(git rev-parse HEAD)
git archive "$revision" | docker build --build-arg "RISH_BUILD_REVISION=$revision" -t "rish:$revision" -
cp deploy/.env.example /tmp/rish-release-test.env
export RISH_IMAGE="rish:$revision"
docker compose -p rish-release-test --env-file /tmp/rish-release-test.env -f deploy/compose.yaml up -d --wait postgres
docker compose -p rish-release-test --env-file /tmp/rish-release-test.env -f deploy/compose.yaml run --rm migrate
docker compose -p rish-release-test --env-file /tmp/rish-release-test.env -f deploy/compose.yaml up -d --wait
pnpm release:smoke http://localhost:18080 "$revision"
RISH_TEST_URL=http://localhost:18080 RISH_BUILD_REVISION="$revision" pnpm test:e2e
```

Use a separate test project and a free loopback port. Bring that project down after testing. Keep the tested image locally or publish it to the project's authorized registry when D-05 is settled.

## Install the tested image

Use the existing pinned Contabo SSH connection. The workstation's authorized access details are in the BanglaCraft deployment notes. Set `RISH_SSH_HOST` to an SSH alias already configured with that connection.

```sh
docker save "rish:$revision" | gzip -1 | ssh "$RISH_SSH_HOST" 'gzip -d | docker load'
```

On the VPS, the clean checkout is `/opt/rish/repo` and the Compose environment is `/opt/rish/production.env`. Keep that file owner-readable and use the values in `deploy/.env.example` as a template for the keys. Generate the database credentials on the VPS and URL-encode the password in `DATABASE_URL` if it uses reserved URL characters. The release script applies migrations before updating the application containers.

```sh
cd /opt/rish/repo
git fetch origin main
git checkout --detach "$revision"
deploy/release.sh "$revision"
```

Copy `deploy/rish.caddy` into the shared Caddy configuration only when creating or repairing the Rish route. The route lives in the shared Caddyfile on this VPS. Keep the existing WordPress and member portal blocks. Take a backup, validate the candidate Caddyfile with its existing imports, and reload Caddy. The shared edge binds the Caddyfile as a single file, so write validated content through the existing mount source and preserve its inode. Subsequent application releases use the same Caddy route.

After the release, check the public domain and repeat the browser matrix. Also load both BanglaCraft sites when changing the shared edge.

```sh
pnpm release:smoke https://rish.bd "$revision"
RISH_TEST_URL=https://rish.bd RISH_BUILD_REVISION="$revision" pnpm test:e2e
```

## Recovery

Keep the previous image locally on the VPS. If startup checks fail during an update, the release script reuses the previously recorded image when available. If a public smoke check fails, restore the previous compatible revision using the same release procedure and verify it again. Database migrations move forward, so assess schema compatibility before an image rollback. Restore the edge file backup and reload Caddy if the first route installation needs to return to the VPS test page. The current image revision is recorded in `/opt/rish/current-revision`.

D-05 remains open for the production API Gateway, automated Git deployment pipeline, and approved WebSocket uses. This VPS release uses a manually promoted Git revision and the existing Caddy TLS edge.

## Identity providers

Set a separate `RISH_AUTH_SECRET` on the VPS using `openssl rand -hex 32`. Keep it stable across releases so outstanding email codes and guest cookies can still be checked. Replacing it invalidates both. Signed-in session records and token hashes are in PostgreSQL.

For Google sign-in, set `RISH_AUTH_ORIGIN=https://rish.bd` and the `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` of a Google OAuth web client. Register `https://rish.bd/api/auth/google/callback` as an authorized redirect URI. The app requests `openid email`. The Google button appears once the storefront has those settings. [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)

For email codes, set `RISH_AUTH_EMAIL_MODE=smtp`, `RISH_AUTH_EMAIL_FROM`, and `RISH_AUTH_SMTP_URL`. A dedicated Google Workspace sender can use `smtps://<encoded-user>:<encoded-app-password>@smtp.gmail.com:465`. URL-encode the username and credential. Keep the secret in `/opt/rish/production.env` and use the Workspace-approved authentication configuration. The `development` mode displays labeled test codes only under `next dev`. [Google Workspace SMTP options](https://support.google.com/a/answer/176600?hl=en)

### Interim Rish mail relay

Rish has a separate send-only Postfix and OpenDKIM relay with its own private Docker network and mail queue. Only the Storefront, Vendor Portal, and BackOffice addresses on that network can submit. The allowed envelope sender is `info@banglacraft.org`. The relay uses the approved existing BanglaCraft DKIM selector and a read-only key mount on the VPS.

When using the relay, build and load the mail image from the same tested Git revision as the app image.

```sh
git archive "$revision:deploy/mail-relay" | docker build \
  --build-arg "RISH_BUILD_REVISION=$revision" -t "rish-mail:$revision" -
docker save "rish-mail:$revision" | gzip -1 | ssh "$RISH_SSH_HOST" 'gzip -d | docker load'
```

Set `RISH_MAIL_RELAY=1`, `RISH_AUTH_EMAIL_MODE=smtp`, `RISH_AUTH_EMAIL_FROM="Rish <info@banglacraft.org>"`, `RISH_AUTH_SMTP_URL="smtp://mail-relay:25/?privateRelay=true"`, and the approved `RISH_MAIL_DKIM_KEY` path in the host-only environment. The release script adds `deploy/compose.mail.yaml` and checks the relay image revision. The private SMTP connection carries no credential. Outbound SMTP uses TLS.

When Rish switches to its own Workspace account, set `RISH_MAIL_RELAY=0`, replace the sender and SMTP URL, and verify a code delivery through the new sender before stopping the interim relay container. If rolling back to a revision before module 01, use the saved pre-module environment with the former image. The identity migration is additive.

## BackOffice activation and recovery

Set `RISH_BACKOFFICE_ORIGIN=https://rish.bd` and generate an independent `RISH_BACKOFFICE_SECRET` with `openssl rand -hex 32` in the restricted production environment. Keep the key stable across releases. BackOffice uses the configured authentication mail transport, including the private relay at its own allowed address when enabled.

After migration 0014 is applied, the host operator initializes the designated PRD account (`superadming@rish.bd`) from the live BackOffice container. Run this from the authorized VPS terminal and give the resulting private 12-character password to the verified designated account owner through an approved private channel. The owner signs in at `https://rish.bd/backoffice/sign-in` using the password and the OTP delivered to `info@banglacraft.org`.

```sh
docker exec -it rish-backoffice-1 pnpm backoffice:bootstrap
```

If deliberate superadmin recovery is required, the host operator uses:

```sh
docker exec -it rish-backoffice-1 pnpm backoffice:bootstrap --recover
```

Recovery revokes existing superadmin sessions and pending OTPs, replaces the password with a newly generated password, and writes an audit record. Deliver the replacement password privately to the verified designated account owner. The same command upgrades an existing passkey-era superadmin after migration 0014.

The superadmin invites staff through `/backoffice/staff`. The mail transport submits the 24-hour activation link to the staff email. An account remains invited until the staff member sets an 8-character password. Both password lengths require uppercase, lowercase, numeric and special characters from `$#?&@`. Every staff sign-in requires a six-digit OTP sent to that staff member's registered work email. OTPs expire after 10 minutes and are single-use. Each account has password and OTP attempt limits, a one-minute cooldown between outstanding code requests and a five-send limit per hour. Resending an invitation replaces the previous link. Disabling access revokes the password, pending OTP, invitation, and sessions immediately. To restore access or recover a regular staff account, disable the account and restore it with a new invitation. D-07 remains open for final approval of permission grants.

Migration 0014 revokes legacy BackOffice sessions and passkeys and marks previous active accounts as invited. Recover the existing superadmin from the host and have that account resend invitations to previously active staff. Invitations for regular staff who were already invited remain usable until their original expiry.

BackOffice JWTs last 15 minutes and require a current active account and persisted session. API callers pass the JWT as `Authorization: Bearer <token>`; the web app uses an HttpOnly session cookie. Use the public sign-in path, a designated test record, and read-only or disposable test data for release smoke. Do not run the opt-in development fixture suite against the live database.

## SSLCommerz Sandbox

Set `RISH_SSLCOMMERZ_STORE_ID` and `RISH_SSLCOMMERZ_STORE_PASSWORD` in the host-managed environment. Set `RISH_AUTH_ORIGIN=https://rish.bd` and register `https://rish.bd/api/payments/sslcommerz/ipn` in the sandbox store. The session specifies per-attempt browser success, fail and cancel URLs. For the interim BanglaCraft sandbox store, set `RISH_SSLCOMMERZ_CALLBACK_BASE_URL=https://banglacraft.org/rish/api/payments/sslcommerz/`. Install [the callback matcher](rish-payment-callbacks.caddy) inside the existing `banglacraft.org` Caddy host block, before the WordPress fallback. Validate and reload the shared edge using the recovery procedure above. The Rish callback paths forward only to Rish, while browser returns redirect to `RISH_AUTH_ORIGIN`. The BanglaCraft membership callback paths retain their existing handler. The adapter uses the SSLCommerz sandbox endpoints exclusively. The hosted gateway chooser displays the methods configured by the merchant; the draft pricing settings enable general online payment and COD. Only enable specific method pricing after confirming the merchant gateway selection under D-12. Rish uses its own delivery address and sends a sandbox placeholder postcode until checkout collects postcodes.

The order receipt can resume an existing pending session and check its status via authenticated provider inquiry. Failed and cancelled attempts release stock and return to a fresh quote, and validated late or mismatched transactions are recorded in `rish_order.payment_exceptions` for reconciliation. Paid orders retain the validation and bank transaction references. Store credentials and payment card details stay out of the repository. [SSLCommerz documentation](https://developer.sslcommerz.com/doc/v4/)

## Fulfillment and order recovery

Migration `0010_fulfillment.sql` adds fulfillment state and timestamps to each sub-order without changing checkout or payment state. Set `RISH_RETURN_WINDOW_DAYS` (draft default 7) to snapshot the return window on new parcels. The vendor may manually enter a courier, tracking number and optional HTTPS tracking URL. Courier selection and the label API are open under D-12.

The `fulfillment-notices` service reads the transactional notification outbox. Configure `RISH_FULFILLMENT_SMS_URL` and `RISH_FULFILLMENT_SMS_TOKEN` for the chosen SMS integration. The provider endpoint accepts a JSON payload with `eventId`, `phone`, `locale` and `message`, authenticates using the bearer token, honors the event ID as an idempotency key, and acknowledges acceptance with a successful HTTP status. The worker retries failed deliveries with bounded exponential backoff. Without provider configuration, localized messages remain queued and the buyer's authorized order updates remain available in the Storefront.

Guest recovery uses the existing email delivery configuration and a verification code scoped to the order and requesting session. It grants access only to the placed guest order proved by that code. D-10 remains open for automatic account association and phone-based recovery.

Cancellation restores only the affected committed reservations, and pre-shipment COD cancellation has no collected amount to refund. A returned parcel or paid online cancellation creates a pending refund based on the snapshotted parcel allocation. Order support staff can manage parcel exceptions and case history. Staff with `finance.manage` may approve and record an externally completed refund with a reference. D-09, D-12 and D-15 govern the eventual provider, settlement and refund execution policy. Module 11 should consume the immutable `rish_order.parcel_events` records and `parcel_refunds` state for reconciliation.

## Draft finance reconciliation and payouts

Migration `0011_finance.sql` adds the settlement snapshot and finance records. Use the same optional `RISH_FINANCE_SETTINGS` JSON in the three apps. The draft defaults are `defaultCommissionBps: 1000`, empty category and shop UUID rate maps (`categoryCommissionBps` and `shopCommissionBps`), `onlineProcessingFeeBps: 0`, and `payoutWeekday: 4` (Thursday at Dhaka midnight, Sunday = 0). Shop overrides take precedence over category rates and the default. Commission is calculated on the stored gross item value, rounded down to integer poisha, and captured per line at checkout. Legacy parcels appear as draft estimates pending an audited staff confirmation of their snapshot.

Reconciliation reads the validated payment attempts and their exceptions, the original parcel allocations, parcel events and refund records. The draft treats platform vouchers and payment promotions as platform funding, the shop voucher as a deduction from merchandise, and the standard, Express and COD buyer charges as pass-through fees. The configurable processing fee is an estimate until provider settlement data is available. A cancelled or entirely returned parcel reverses its original vendor net, with the buyer refund recorded separately. COD remittance records accept a unique provider/line reference and an optional parcel match; partial collections accumulate until the parcel's expected amount matches. Adjustments are signed integer-poisha records with a unique reference and a reason. Unmatched or discrepant records require review.

Vendor earnings are shop-scoped. BackOffice finance reads use `finance.read` and writes use `finance.manage`. Weekly preparation assigns eligible parcels to one draft per cutoff, captures their allocation, and audits changes; re-preparation is idempotent, and a stale draft requires a refresh before export. The CSV is a reconciliation draft without payout destination credentials. Production disbursement and actual refund/payment-fee settlement await D-12 and the final D-15 allocation policy.

## Marketplace settings and campaigns

Migration `0012_marketplace_settings.sql` adds append-only policy versions and a nullable order reference to the effective version. Configure the initial policy with the shared app settings (`RISH_PRICING_SETTINGS`, `RISH_FINANCE_SETTINGS`, `RISH_RETURN_WINDOW_DAYS`, `RISH_OFFER_RANKING_WEIGHTS`). BackOffice `/backoffice/settings` saves audited, immediately effective policy versions under `settings.manage`. All three apps use the same database policy. Provider methods other than COD, vouchers and payment promotions, processing fee estimates and the payout weekday remain deployment-owned. Existing order allocation and return snapshots retain their original values. Campaigns use the existing storefront schedule, with optimistic revision checks and audited publishing under `settings.manage`. The `/backoffice/reports` export uses the underlying application or order read permission and records an audit event.

## Launch monitoring and privacy

Migration `0013_launch_observability.sql` adds tab-local journey stages and order-placement links, daily structured commerce request outcome counters, and typed doorstep COD refusal evidence on parcel events. The existing order-holds worker prunes journey records after 30 days. The BackOffice workload report uses `orders.read` for the last 30 days of observed conversion, order and delivery measures, payment attempt statuses and checkout/payment request failures. Failed provider validation/session requests and reconciliation exceptions emit structured JSON log messages with `alert: true`, with aggregate counts retained in PostgreSQL. Use the existing VPS container logs to inspect these signals. An external alert destination and production SLO thresholds remain decisions for launch operations.

Buyer account deletion removes the credential, account cart, active sessions, account-owned unplaced quotes, order recovery grants and linked journey data. It removes account ownership of retained transaction records and pseudonymizes buyer audit actors. The service retains order contact snapshots for the recorded fulfillment, refund and reconciliation purposes. The original order email remains eligible for the verified order recovery flow. The anti-abuse email challenge records retain their existing short expiry and cleanup rules. Confirm long-term transaction retention and deletion obligations before launch. Vendors receive the phone number while fulfilling their own parcel and a masked phone after delivery or cancellation. Vendor parcel responses omit the buyer email.

The Storefront serves its install manifest, icons, robots and sitemap from the same origin. The service worker fetches navigation from the network and stores only a bilingual offline fallback, without caching private order, cart or account content. Product and canonical category pages are indexable; staff, vendor and private customer routes retain `noindex`.
