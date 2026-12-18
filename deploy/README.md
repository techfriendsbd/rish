# Release to rish.bd

Rish runs on the shared Contabo VPS in Docker Compose project `rish` under `/opt/rish`. The existing Caddy container terminates HTTPS for the shared host. The `rish.bd` block forwards to `rish-router:8080` on the shared Docker network. HAProxy sends requests with their full paths and original host headers to the owning service.

| Public path on `https://rish.bd` | Target |
| --- | --- |
| `/vendor` and `/vendor/*` | Vendor Portal, port 3001 |
| `/backoffice` and `/backoffice/*` | BackOffice, port 3002 |
| `/` and other paths | Customer Storefront, port 3000 |

The API routes are `/api/health`, `/vendor/api/health`, and `/backoffice/api/health`. Each route checks PostgreSQL for the foundation schema and responds with the app ID and Git revision. A missing migration or database connection returns HTTP 503. Docker also labels the release image with that Git revision.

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
