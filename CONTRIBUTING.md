# Contributing to NetPulse Telemetry

Thanks for helping improve NetPulse Telemetry. This guide covers the local workflow and the documentation sync checklist to run before every release.

## Local development

```bash
npm install
npm run dev
# landing page:   http://127.0.0.1:3000
# live dashboard: http://127.0.0.1:3000/app
# public demo:    http://127.0.0.1:3000/demo
```

Run the full release gate before pushing:

```bash
npm run verify:release   # tsc --noEmit && npm test && npm run build
npm run check:docs       # README + landing test counts match the real Vitest run
```

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Marketing landing page (Signal Blueprint design) |
| `/app` | Live dashboard — loopback-only on `127.0.0.1`, full OS/network access |
| `/demo` | Public synthetic demo — forced Demo Mode, read-only, safe for hosted deploy |

## Release sync matrix

README, the landing page, and `/demo` are the product surface. Keep them honest when behavior changes — you do not need to touch all three for every commit.

| Change type | README | Landing (`/`) | Demo (`/demo`) |
| --- | --- | --- | --- |
| Bug fix / internal refactor / perf (no visible behavior change) | No | No | No |
| Security hardening, env vars, API or deployment changes | Yes (Security, Env, API, Limitations) | Only if Security/FAQ claims change | Only if public-demo guardrails change |
| New user-visible feature | Yes (Feature map, Testing, Limitations) | If it changes the value prop, feature cards or FAQ | **Yes** — support it in Demo Mode and add demo data |
| Dashboard UI changes | Refresh `docs/screenshots/` via `npm run screenshots` | If hero/tour visuals or claims change | Only if landing uses that view |
| Test count / stack changes | Update counts in highlights + Testing | Update hero chip and credibility stats | No |
| Route / deploy / domain changes | Yes | Yes (CTA links, FAQ) | Yes (back / self-host links) |

## Checklist for a new feature

1. **Demo Mode support** — add a `mode === 'demo'` branch in `src/lib/demo.ts` / `src/lib/demo-extras.ts` (and the matching API route) so the feature works on `/demo` without hardware, OS calls or saved credentials.
2. **Public demo allowlist** — if you add an API route, update `src/lib/public-demo.ts`: add it to the demo-safe allowlist only if it is read-only/synthetic, otherwise leave it blocked. New `POST`/`DELETE` routes must not become reachable on a public demo host.
3. **Dashboard / app changes** — update README feature map, API reference, env table and limitations as needed; update `.env.example` for new env vars.
4. **Landing page (`src/components/landing/LandingPage.tsx`)** — only when the feature changes the headline, feature cards, security claims, FAQ or stats. Do not turn the page into a changelog.
5. **Public demo page (`src/components/PublicDemo.tsx`)** — keep the full-width, single-scroll layout; add jump pills only when a new dashboard tab is added.
6. **Test counts** — if tests were added/removed, update the counts in `README.md` (Engineering highlights + Testing) and `src/components/landing/LandingPage.tsx` (hero chip + credibility stats), then run:
   ```bash
   npm run check:docs
   ```
   It runs the real Vitest suite and verifies every quoted count; it fails with a clear diff if README or landing copy is stale.
7. **Screenshots** — if the dashboard UI changed, rebuild and regenerate `docs/screenshots/`:
   ```bash
   npm run build && npm run screenshots
   ```
8. **Release gate** — run `npm run verify:release` and make sure it exits 0 before committing.

## Deployment notes

- Vercel auto-deploys `main`. Production needs the env var `NETPULSE_PUBLIC_DEMO=1` (optional: `NETPULSE_PUBLIC_DEMO_SECRET`) so `/demo` works without exposing OS tooling.
- Waitlist delivery (optional env): `NETPULSE_WAITLIST_EMAIL` (default `ilham@teknohere.com`, sendm8 email-in-URL AJAX relay — click the first confirmation email from `notify@sendm8.com`) or `NETPULSE_WAITLIST_WEBHOOK_URL` (Formspree/Zapier JSON webhook). Landing-page click tracking uses first-party Vercel Web Analytics on Vercel (`VERCEL=1`) or with `NETPULSE_ENABLE_ANALYTICS=1`; events are filtered to `/` only.
- After deploying, verify:
  - `/` and `/demo` return 200 on the public URL.
  - `/api/scan?mode=live` returns `"source": "demo"` (Demo Mode is forced).
  - `/api/passwords` and `/api/router-apply` return `403`.
  - `POST /api/waitlist` with an authenticated landing-page cookie returns `{ "ok": true }` and arrives at the configured email/webhook.
- Keep the README `[Live Demo on Vercel](...)` link pointed at a domain that is publicly reachable (not behind Vercel SSO / Deployment Protection).
- Serverless function `export const maxDuration` values must be within Vercel plan limits (Pro: 1–1800s; Hobby: 1–300s).

## Code style

- TypeScript strict; run `npm run typecheck` before committing.
- Keep comments about intent and rationale — no tool-provenance notes in committed files.
- Never commit real SSIDs, BSSIDs, MAC addresses, WiFi passwords or screenshots from live networks; use Demo Mode synthetic data.
