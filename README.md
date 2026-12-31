<p align="center">
  <img src="./readme_asset/banner.png" alt="Project banner" width="100%" />
</p>

<p align="center">
  <strong>The Open Home For You’re Sites | In Open Source We Trust</strong>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#getting-started">Getting Started</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <a href="https://github.com/netgoat-xyz/netgoat">
    <img src="https://img.shields.io/github/stars/netgoat-xyz/netgoat?style=flat-square&color=292D32" />
  </a>
  <a href="https://github.com/netgoat-xyz/netgoat/blob/main/LICENSE">
    <img src="https://img.shields.io/github/license/netgoat-xyz/netgoat?style=flat-square&color=292D32" />
  </a>
</p>

The NetGoat control panel (`apps/frontend-v2`) is the production Next.js 16 App
Router application for managing teams, domains, DNS, WAF rules, routes, TLS,
access policies, analytics, and logs, backed by MongoDB and Better Auth. This
branch is wired as the production `frontend` service in Compose;
`apps/frontend` is kept only for reference.

## Features

- **Team-scoped workspace.** Users belong to teams; teams own domains, and
  domains own nested subdomains with their own edge policies. Built-in roles
  (`owner`, `admin`, `billing_manager`, `member`, `viewer`) map to a permission
  matrix, and every new user gets a personal team.
- **Full domain and edge control.** Manage DNS records, TLS certificates,
  WAFL 1.0 WAF rules (and legacy compiled expressions), IP/identity access
  policies, reverse proxy configurations, route policies, analytics, logs, and
  domain settings.
- **Modern authentication.** Better Auth provides email/password sign-up with
  verification, magic links, email OTPs, password reset, and optional social
  sign-in (GitHub, GitLab, Discord when both client ID and secret are set).
- **Two-factor authentication.** The Better Auth `twoFactor` plugin enables
  TOTP enrollment with QR/secret display and single-use backup codes. Password
  sign-in redirects to `/auth/two-factor` when a second factor is required, and
  users manage 2FA from Account → Security. Verification errors are mapped to
  clear, actionable messages.
- **Abuse-detection controls.** `/admin/settings` includes an **Abuse
  detection** tab for editing thresholds, durations, and a one-per-line
  IPv4/IPv6/CIDR allowlist (max 64 entries). Client and server validation reject
  out-of-range or non-integer values and invalid/duplicate allowlist entries;
  changes persist to `Settings.agentConfig.abuse_detection` and are published
  to agents by the stream server.
- **Admin suite.** Administrators manage users, system state, platform
  settings, logs, incidents, alerts, analytics, content, and feedback.
- **Request guard in production.** A wrapper stamps the client address from
  the socket or trusted proxy, applies a per-client token bucket, caps
  in-flight requests, enforces timeouts, and caches the anonymous landing page.
- **Hardened API routes.** Public analytics ingest is schema-validated and
  capped; admin uploads verify magic bytes (SVG rejected) and enforce size and
  rate limits; cron verification fails closed without `CRON_SECRET`.
- **SEO and metadata.** Public pages carry canonical URLs, Open Graph/Twitter
  cards, and JSON-LD; `robots.txt`, `sitemap.xml`, and
  `manifest.webmanifest` are generated from shared helpers while private
  routes are `noindex` with `X-Robots-Tag`.
- **Validated data layer.** Zod checks request bodies and route policies;
  Mongoose models define teams, domains, DNS records, proxies, settings,
  sessions, alerts, analytics, incidents, feedback, and posts.
- **Unit-tested helpers.** 40 tests across 5 files cover abuse-detection
  validation, rate limiting, server-guard logic, SEO helpers, and two-factor
  utilities.

## Architecture

### Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16.5.3 (App Router, React 19.3.1) |
| Language | TypeScript 6.0.3 |
| Styling | Tailwind CSS 4, Base UI / shadcn primitives, `motion` |
| Icons | Hugeicons |
| Auth | Better Auth 1.7.30 (`dash`, `admin`, `magicLink`, `emailOTP`, `twoFactor`) |
| Database | MongoDB via Mongoose 9 / MongoDB driver 7 |
| Email | Resend |
| Billing | Polar (optional; inert when unset) |
| Validation | Zod 4 |
| Package manager | Bun 1.4.5+ |

### Route map

**Public and auth pages**

| Path | Purpose |
| --- | --- |
| `/` | Marketing landing page (SEO metadata, JSON-LD, canonical) |
| `/status`, `/privacy`, `/terms` | Public pages |
| `/manifest`, `/robots`, `/sitemap` | Generated metadata routes |
| `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/verify-email` | Email/password flows |
| `/auth/login/magic-link`, `/auth/register/magic-link` | Magic-link flows |
| `/auth/login/otp`, `/auth/register/otp` | Email OTP flows |
| `/auth/two-factor` | TOTP / backup-code challenge after password sign-in |
| `/banned`, `/logout`, `/forbidden`, `/unauthorized`, `not-found`, `error` | State pages |

**Workspace (`/dashboard`)**

| Path | Purpose |
| --- | --- |
| `/dashboard` | Workspace overview |
| `/dashboard/teams`, `/dashboard/teams/new` | Team list and creation |
| `/dashboard/[teamName]` | Team overview |
| `/dashboard/[teamName]/{activity,settings,integrations,domains,new}` | Team management |
| `/dashboard/[teamName]/[domainName]` | Domain overview |
| `.../dns`, `ssl`, `waf`, `access`, `reverse-proxies`, `analytics`, `logs`, `settings` | Domain DNS, TLS, WAF, access, proxies, analytics, logs, settings |
| `/dashboard/[teamName]/[domainName]/subdomains` | Subdomain list |
| `/dashboard/[teamName]/[domainName]/subdomains/[subdomain]` | Subdomain overview |
| `.../subdomains/[subdomain]/{waf,ssl,access,reverse-proxies}` | Per-subdomain policy |

**Account and admin**

| Path | Purpose |
| --- | --- |
| `/account`, `/account/activity`, `/account/billing`, `/account/security` | User account; security hosts 2FA enrollment and backup codes |
| `/admin` | Admin overview |
| `/admin/alerts`, `analytics`, `content`, `content/new`, `content/[id]`, `feedback`, `incidents`, `logs`, `settings`, `system`, `users` | Administration |

`/admin/settings` is a tabbed editor for platform settings and edge policy.
`getAdminSettings` projects `Settings.agentConfig.dynamic_rules` and
`Settings.agentConfig.abuse_detection` into the form; the **Abuse detection**
tab validates client-side (`validateAbuseDetectionConfig`) and
`updateAbuseDetectionAction` revalidates on the server before writing
`Settings.agentConfig.abuse_detection`. The stream server publishes the change
to agents on its next snapshot.

### Authentication and sessions

`lib/auth.ts` configures Better Auth with its own MongoDB client (pool size 20,
minimum pool 1, 10 s server selection timeout, 45 s socket timeout, IPv4
family) against the same `MONGODB_URI` database.

- **Plugins:** `dash()` and `admin()` for account/admin operations,
  `magicLink({ storeToken: "hashed" })`,
  `emailOTP({ storeOTP: "hashed", overrideDefaultEmailVerification: true, sendVerificationOnSignUp: true })`,
  and `twoFactor({ issuer: APP_NAME })`.
- **Email/password:** password length 10–128, `requireEmailVerification: true`,
  and `changeEmail.enabled`.
- **User fields:** `role` (`user` default, `admin`), `banned` (default false),
  `banReason`, `banExpires`.
- **Two-factor flow:** the client registers `emailOTPClient()`,
  `magicLinkClient()`, and `twoFactorClient()`; the login form checks for
  `twoFactorRedirect` and routes to `/auth/two-factor`, where TOTP codes or
  backup codes are verified. `lib/two-factor.ts` extracts the TOTP secret from
  an `otpauth://` URI, formats secrets, normalizes backup codes
  case-sensitively, and maps Better Auth error codes to readable messages.
- **Social providers** are registered only when both client ID and secret are
  present.
- **Client IP:** `advanced.ipAddress.ipAddressHeaders` uses the trusted header
  list from `getTrustedIpHeaders()` (default `x-netgoat-cip`, stamped by the
  panel guard).
- **Rate limits:** Better Auth's 60-second window with default max 100, plus
  custom rules: sign-in email 8/60 s, sign-up 5/600 s, magic link 3/300 s,
  social sign-in 20/300 s, email OTP send 3/300 s and verify 10/300 s, forgot
  password 3/300 s, reset password 5/300 s.
- **Registration gate:** a `databaseHooks.user.create.before` hook rejects
  sign-ups with `Registration is currently disabled.` when
  `Settings.registrationEnabled === false`; admin-plugin provisioning bypasses
  the hook.
- **Personal team:** an `after` hook calls `ensurePersonalTeam` for each new
  user.
- **Trusted origins:** the configured site URL(s) plus localhost ports in
  development.

Auth API routes are served by Better Auth at `/api/auth/[...all]`.

### API routes

| Route | Methods | Behavior |
| --- | --- | --- |
| `/api/health` | `GET` | Static `{"status":"ok"}` with `Cache-Control: no-store`; exempt from the guard's rate limit and admission gate |
| `/api/auth/[...all]` | `*` | Better Auth handler |
| `/api/analytics` | `POST` | Public event ingest. Body ≤ 16 KiB, 240 requests/min per IP, Zod-validated. Always returns `204` even if the insert fails; `413` oversize, `429` rate-limited, `400` invalid |
| `/api/admin/logs` | `GET` | Admin only. `limit` 1–500 (default 200); `no-store` |
| `/api/cron/verify-domains` | `GET`, `POST` | Requires `Authorization: Bearer $CRON_SECRET`; fails closed with `503` when unset, `401` on mismatch. Checks up to 50 pending domains with concurrency 8, 5 s DNS timeout, 30-minute recheck window |
| `/api/upload` | `POST` | Admin only. Body ≤ 2 MiB; verifies magic bytes for PNG, JPEG, GIF, WebP, AVIF; SVG rejected; 30/min; writes a random UUID filename under `public/uploads` |

### Access guards

`lib/auth-guards.ts` provides `getSession`, `getSessionUser`, `requireUser`
(redirects to `/auth/login`, or `/banned` when banned), `getTeamContext`,
`assertTeamAccess(slug, capability)` (resolving `@me` to the personal team),
`requireAdminPage` (redirects non-admins to `/forbidden`), `assertUser`,
`assertAdmin`, `findTeamForUser`, and `listUserTeams`.

### Panel request guard

The production entrypoint `server.mjs` wraps the standalone Next listener:
it replaces `http.createServer` before importing the generated `server.js`, so
every request passes through `server-guard.mjs` first.

- **Client IP:** resolves the direct socket address (or the forwarding chain
  only when the socket peer is inside `PANEL_TRUSTED_PROXY_CIDRS`) and stamps
  it into `x-netgoat-cip`. Existing client-supplied values are not trusted.
  Compose includes `172.16.0.0/12` so the `netgoat` agent can forward the real
  client address.
- **Rate limit:** token bucket of 600 requests/minute with burst 120 per
  resolved client; up to 20,000 clients are tracked and the table is pruned at
  the cap.
- **Admission gate:** at most 64 concurrent in-flight requests; excess requests
  are rejected rather than queued without bound.
- **Timeouts:** bounded request handling for the Next server.
- **Anonymous HTML cache:** only paths in `PANEL_CACHEABLE_PATHS` (default `/`)
  are cached, 30 seconds by default, up to 1 MiB per response and 32 entries.
  Requests with a cookie, RSC requests, or non-HTML responses bypass the cache.
- `/api/health` is exempt from the guard's checks.

### Data models

| Model | Collection | Highlights |
| --- | --- | --- |
| `User` | `user` (Better Auth compatible) | `role`, `banned`/`banReason`/`banExpires`, experiments, domain caps/stats, unique email |
| `Team` | `teams` | Capability list, built-in roles and permission matrix, members, invites |
| `Domain` | `domains` | Unique partial indexes on team+domain and user+domain; embedded WAF rules (`language` `wafl` or legacy expression, `action` `BLOCK`/`ALLOW`/`LOG`, priority, enabled), access control (`off`/`allowlist`/`blocklist`/`inherit`, CIDRs, identity modes), subdomains, reverse proxies, route policy, verification, stats |
| `DNSRecord` | `dnsrecords` | Domain, type, name, value, TTL, priority, proxied, active; read by `stream-server` |
| `ProxyConfig` | `proxyconfigs` | Team/domain/name, subdomain, upstreams, load balancing, health checks, timeouts, keepalive, TLS settings, headers, rewrites, buffering, retries, WebSocket flag, stats, enabled |
| `Settings` | `settings` | Single unkeyed document: site name, registration, maintenance mode, Sentry, feature flags, limits, banner, `agentConfig` (including `dynamic_rules` and `abuse_detection`), plugin snapshot, legacy fields |
| `Session` | `sessions` | Dashboard session data |
| `Alert`, `Analytics`, `Incident`, `Feedback`, `Post` | respective collections | Dashboard features |

`Settings.plugins` uses a strict installation schema: `plugin_id` ≤ 128
characters, `factory_id` ≤ 80, `version` ≤ 128, `sha256` as 64 lowercase hex,
`api_version` `middleware/v1`, `granted_capabilities` subset of
`request.read`, `route.read`, `response.write`, and a bounded `config`. The
frontend never uploads or executes plugin code.

Route policy schemas in `lib/control-plane.ts` validate cache (TTL 1–86400,
max entries 1–100000, max body 1 KiB–100 MiB), bandwidth (1 KiB–10 GiB/s and
burst), key modes (`ip`, `host`, `route`, `global`), PEM certificate/key pairs,
WAF actions and languages, CIDR lists (up to 64 entries), and access modes.

### Next.js configuration, headers, and SEO

`next.config.ts` sets:

- `output: "standalone"` with `transpilePackages: ["@netgoat/wafl"]`.
- Body limits: `proxyClientMaxBodySize` 6 MB and server actions 6 MB.
- `experimental.authInterrupts: true`.
- `X-Robots-Tag: noindex, nofollow` for `/api`, `/auth`, `/dashboard`,
  `/account`, `/admin`, `/banned`, and `/logout`.
- `poweredByHeader: false`.

Security headers (CSP with `default-src 'self'` and `'unsafe-inline'` for
scripts/styles, `frame-ancestors 'none'`, one-year HSTS, `nosniff`, and related
headers) are applied by the app and guard.

Public pages (`/`, `/status`, `/privacy`, `/terms`) carry canonical URLs, Open
Graph/Twitter cards, and JSON-LD; `robots.txt`, `sitemap.xml`, and
`manifest.webmanifest` are generated from `lib/seo.ts`. Private areas are
disallowed in `robots.txt`, marked `noindex`, and send `X-Robots-Tag`.
`NEXT_PUBLIC_SITE_URL` is inlined at build time into statically generated pages
and metadata routes, so set it before `bun run build` or the Docker build
(Compose passes it as a build arg). If unset, it falls back to
`BETTER_AUTH_URL`, then `http://localhost:3002`.

## Getting Started

### Prerequisites

- Bun 1.4.5 or newer
- Node.js 26 or newer (runtime for the production image)
- A MongoDB instance (local or Atlas)

### Run locally

```bash
cp .env.example .env      # fill in the required values
bun install
bun run dev               # http://localhost:3002
```

`MONGODB_URI` and `BETTER_AUTH_SECRET` are required. `serverEnv()` parses the
schema on first call and fails loudly with `Invalid server environment` when
values are missing or malformed. Because `lib/auth.ts` calls `serverEnv()` at
module scope, a production build needs build-time placeholders for
`MONGODB_URI`, `BETTER_AUTH_SECRET`, and `NEXT_PUBLIC_SITE_URL`; the Dockerfile
supplies them as `ARG` defaults and the real values are injected at runtime.
`RESEND_APIKEY` is optional at boot but required to deliver magic-link and OTP
email; `EMAIL_FROM` defaults to `noreply@netgoat.app`.

In the container image, `server.mjs` wraps the generated standalone server with
the request-boundary guard described above.

### Configuration

All variables are documented in [`.env.example`](.env.example). Core values:

| Variable | Required | Notes |
| --- | --- | --- |
| `MONGODB_URI` | yes | Valid MongoDB connection string |
| `BETTER_AUTH_SECRET` | yes | At least 16 characters; generate with `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | optional | Valid URL; used for auth callbacks and as a `NEXT_PUBLIC_SITE_URL` fallback |
| `NEXT_PUBLIC_SITE_URL` | optional (required in production builds for correct public URLs) | Inlined at build time; falls back to `BETTER_AUTH_URL`, then `http://localhost:3002` |
| `RESEND_APIKEY` | optional | Enables Resend delivery for magic links and OTPs |
| `EMAIL_FROM` | optional | Defaults to `noreply@netgoat.app` |
| `EXTERNAL_API_URL` | optional | Defaults to `http://localhost:8787`; the app only calls the public `/health` endpoint |
| `CRON_SECRET` | optional | Required for `/api/cron/verify-domains`; route fails closed with `503` when unset |
| `GITHUB_*`, `GITLAB_*`, `DISCORD_*` | optional | Social sign-in enabled only when both client ID and secret are set |
| `POLAR_ACCESS_TOKEN`, `POLAR_SERVER`, product IDs and prices | optional | Billing integration; features are inert when unset |
| `TRUSTED_IP_HEADERS` | optional | Headers Better Auth trusts for client IP; default `x-netgoat-cip` |
| `PANEL_TRUSTED_PROXY_CIDRS` | optional | Proxy peers allowed to supply forwarding headers; default loopback (`127.0.0.0/8,::1/128`), `none` trusts no header |
| `PANEL_RATE_LIMIT_PER_MINUTE` / `PANEL_RATE_LIMIT_BURST` | optional | Defaults `600` / `120` |
| `PANEL_MAX_INFLIGHT` | optional | Default `64` |
| `PANEL_CACHEABLE_PATHS` | optional | Comma-separated anonymous HTML cache paths; default `/` |
| `PANEL_PAGE_CACHE_TTL_SECONDS` / `PANEL_PAGE_CACHE_MAX_BYTES` | optional | Defaults `30` / `1 MiB` |

The frontend deliberately does **not** receive a stream-server API key.
`EXTERNAL_API_URL` points at `http://stream-server:8787`, but the app only
calls its public `/health` endpoint: the stream read key would unlock
`/domains`, which publishes TLS private keys and password hashes. The
internet-facing frontend must never hold that credential.

Never commit `.env`. Only `.env.example` with placeholder values belongs in
Git.

### Scripts

| Command | Purpose |
| --- | --- |
| `bun run dev` | Development server on port 3002 |
| `bun run build` | Production build (standalone output) |
| `bun run start` | Serve the production build on port 3002 |
| `bun run lint` | ESLint (Next.js core-web-vitals + TypeScript rules) |
| `bun run typecheck` | `tsc --noEmit` |
| `bun test lib` | Unit tests (`lib/*.test.ts`, 40 tests across 5 files) |

### Docker

```bash
docker build \
  --build-arg NEXT_PUBLIC_SITE_URL=https://app.example.com \
  -t netgoat-frontend .
docker run --rm -p 3000:3000 --env-file .env netgoat-frontend
```

The image uses Next.js standalone output on a distroless Node 26 base, runs as
`nonroot`, and exposes port `3000` (`PORT=3000`, `HOSTNAME=0.0.0.0`,
`CMD ["server.mjs"]`). A Compose service builds `apps/frontend-v2` with the
`frontend_uploads` volume mounted at `/app/public/uploads` and health-checks
`/api/health`. Published images live at `ghcr.io/netgoat-xyz/frontend`.

Note that local scripts listen on port `3002` while the container listens on
port `3000`.

### Deployment

The app needs a MongoDB instance, outbound HTTPS for Resend and OAuth providers,
and a writable upload path if `/api/upload` is used. Terminate TLS at a reverse
proxy and set `BETTER_AUTH_URL` / `NEXT_PUBLIC_SITE_URL` to the public origin.
`CRON_SECRET` authorises `/api/cron/verify-domains`, which should be called by a
scheduler with `Authorization: Bearer $CRON_SECRET`.

### Failure modes

| Symptom | Cause |
| --- | --- |
| App exits at startup with an env validation error | Missing `MONGODB_URI`, `BETTER_AUTH_SECRET`, or malformed URL |
| Sign-ups fail with "Registration is currently disabled." | `Settings.registrationEnabled` is false (admin-provisioned accounts still work) |
| Sign-in rate limits are shared or per-proxy | `TRUSTED_IP_HEADERS` or `PANEL_TRUSTED_PROXY_CIDRS` does not match the actual proxy chain |
| `/api/cron/verify-domains` returns `503` | `CRON_SECRET` is unset |
| Uploads disappear after restart | `frontend_uploads` volume is not mounted at `/app/public/uploads` |
| Guard rate-limits legitimate users behind a proxy | Client IP is not forwarded in `x-netgoat-cip` from a CIDR listed in `PANEL_TRUSTED_PROXY_CIDRS` |
| Sign-in redirects to `/auth/two-factor` and codes are rejected | TOTP clock drift, an expired challenge cookie, or a used backup code — sign in again if the challenge expired |

## Documentation

- [Frontend service guide](../docs/content/docs/services/frontend.mdx)
- [Distributed agents guide](../docs/content/docs/deployment/distributed.mdx)
- [Dockerfiles guide](../docs/content/docs/deployment/dockerfiles.mdx)
- [Environment template](.env.example), [security policy](SECURITY.md), and [contributing guide](CONTRIBUTING.md)

## Roadmap

- Expand abuse-detection presets and operator guidance in the admin settings
  UI while keeping stream-server and agent validation authoritative.
- Broaden end-to-end coverage for authentication, two-factor, and admin flows.
- Continue hardening team roles, billing, and domain verification workflows.
- Keep the request guard and proxy trust defaults aligned with deployment
  guides as topologies evolve.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Work on a branch, keep pull requests
focused, and make sure `bun run lint`, `bun run typecheck`, `bun test lib`, and
`bun run build` pass before requesting review. Report vulnerabilities per
[SECURITY.md](SECURITY.md); do not open a public issue.

The project is licensed under the [GNU Affero General Public License v3.0](LICENSE).
NetGoat branding and mascot artwork are project assets and are not licensed for
reuse as third-party branding.
