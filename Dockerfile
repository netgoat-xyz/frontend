# syntax=docker/dockerfile:1

FROM oven/bun:1.5.0-alpine AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json bun.lock ./
# `@netgoat/wafl` is a local `file:vendor/wafl` dependency, so its manifest and
# sources must be present before the frozen install runs.
COPY vendor/wafl ./vendor/wafl
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile

FROM oven/bun:1.5.0-alpine AS builder
WORKDIR /app
# `lib/auth.ts` constructs the Better Auth instance at module scope, so the
# env contract is validated during `next build`. These are build-time
# placeholders only — real values are injected at runtime and never baked in.
ARG MONGODB_URI="mongodb://127.0.0.1:27017/netgoat"
ARG BETTER_AUTH_SECRET="build-time-placeholder-not-a-real-secret"
ARG NEXT_PUBLIC_SITE_URL="http://localhost:3002"
ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production \
    MONGODB_URI=$MONGODB_URI \
    BETTER_AUTH_SECRET=$BETTER_AUTH_SECRET \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN bun run build
# Runtime secrets are injected by the platform. Never ship local env files in
# the standalone output; remove them while the builder still has a shell
# (the distroless runtime stage has none).
RUN rm -f .next/standalone/.env .next/standalone/.env.*

FROM gcr.io/distroless/nodejs26-debian13:nonroot AS runner
LABEL org.opencontainers.image.description="NetGoat frontend (Next.js) runtime" \
      org.opencontainers.image.base.name="gcr.io/distroless/nodejs26-debian13:nonroot" \
      org.opencontainers.image.source="https://github.com/netgoat-xyz/frontend"
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NODE_OPTIONS=--max-old-space-size=512
COPY --from=builder --chown=nonroot:nonroot /app/.next/standalone ./
COPY --from=builder --chown=nonroot:nonroot /app/.next/static ./.next/static
COPY --from=builder --chown=nonroot:nonroot /app/public ./public
# Admin image uploads write under public/uploads; create a nonroot-owned mount
# point so a writable volume can be attached to the read-only root filesystem.
# The distroless runner is nonroot already; use its uid 65532 without chown
# (which requires root).
RUN ["/nodejs/bin/node", "-e", "require('node:fs').mkdirSync('public/uploads',{recursive:true})"]
# The standalone tracing does not include custom entry points, so the request
# guard and its wrapper must be copied explicitly.
COPY --from=builder --chown=nonroot:nonroot /app/server.mjs ./server.mjs
COPY --from=builder --chown=nonroot:nonroot /app/server-guard.mjs ./server-guard.mjs
USER nonroot:nonroot
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --retries=10 --start-period=30s \
  CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["server.mjs"]
