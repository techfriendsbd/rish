FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
RUN npm install --global pnpm@10.33.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/storefront/package.json apps/storefront/
COPY apps/vendor/package.json apps/vendor/
COPY apps/backoffice/package.json apps/backoffice/
COPY packages/rish/package.json packages/rish/
COPY packages/db/package.json packages/db/

FROM dependencies AS build
RUN --mount=type=cache,id=rish-pnpm,target=/pnpm/store pnpm install --frozen-lockfile --store-dir=/pnpm/store
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build && rm -rf apps/*/.next/cache

FROM dependencies AS runtime
ARG RISH_BUILD_REVISION
RUN test -n "$RISH_BUILD_REVISION"
RUN --mount=type=cache,id=rish-pnpm,target=/pnpm/store pnpm install --prod --frozen-lockfile --store-dir=/pnpm/store
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 RISH_BUILD_REVISION=$RISH_BUILD_REVISION
LABEL org.opencontainers.image.revision=$RISH_BUILD_REVISION
COPY --chown=node:node apps apps
COPY --chown=node:node packages packages
COPY --chown=node:node deploy/next-config.mjs deploy/
COPY --chown=node:node fonts fonts
COPY --from=build --chown=node:node /app/apps/storefront/.next apps/storefront/.next
COPY --from=build --chown=node:node /app/apps/vendor/.next apps/vendor/.next
COPY --from=build --chown=node:node /app/apps/backoffice/.next apps/backoffice/.next
USER node
