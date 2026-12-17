# NetPulse Telemetry — WiFi Analyzer, Network Diagnostics & Router Optimizer

A local-first WiFi telemetry dashboard built with **Next.js 15 (App Router)**, **TypeScript strict**, **Tailwind CSS** and **Node.js child_process**. It scans the real radio through native OS commands, scores channels, audits Wi-Fi security, discovers LAN devices, measures bufferbloat/DNS, checks public-WiFi safety, and streams live walk-test telemetry over SSE.

The UI is converted from `design-reference.html` into modular React components with the same dark telemetry design system (deep slate, emerald/amber/rose/cyan semantic colours, Inter + JetBrains Mono, bento grid, tabbed panels).

[Live Demo on Vercel](https://netpulse-two-lovat.vercel.app/)

### Engineering highlights

- **Resilient persistence** — crash-safe atomic JSON stores on local disk with graceful fallback to a bounded in-memory store when the filesystem is read-only/ephemeral (e.g. serverless), FIFO eviction under configurable file/byte caps, and lazy 30-day auto-pruning of diagnostics history.
- **Security & data integrity** — strict Content-Security-Policy and HTTP security headers, loopback-only Host/Origin/Sec-Fetch-Site guards, per-boot HttpOnly session token against CSRF/DNS rebinding, per-client sliding-window rate limiting (`429` + `Retry-After`), CSV exports with formula-injection sanitization and UTF-8 BOM, and prototype-pollution-safe JSON import/restore with strict schema, numeric and depth validation.
- **Offline-first PWA & cross-tab sync** — installable PWA with `navigator.onLine` detection, network-first cached read-only APIs while offline, versioned Service Worker caches with automatic cleanup of stale buckets on activate, and `BroadcastChannel`/`localStorage` events that refresh history and comparisons across open tabs.
- **Automated testing** — 127 passing Vitest unit/integration tests (24 files) plus Playwright E2E coverage for the persistence lifecycle, offline simulation, Huawei ONT automation and security headers, all gated by `npm run verify:release` (`tsc --noEmit && npm test && npm run build`).

### Screenshots

Captured in **Demo Mode** with synthetic network data — no real SSIDs, BSSIDs or credentials. Regenerate with `npm run build && npm run screenshots`.

### Product tour video

The landing page embeds a 33-second muted, captioned walkthrough of the public demo at `/#watch`:

- `public/media/netpulse-tour.mp4` — 1440×810, 30 fps H.264 (~3.7 MB)
- `public/media/netpulse-tour-poster.webp` — poster frame for reduced-motion/first paint

It autoplays only when scrolled into view, loops, respects `prefers-reduced-motion`, and exposes a visible Play/Pause button.

### Windows desktop beta waitlist

The landing page includes a `#windows-beta` section (`src/components/landing/WindowsBetaWaitlist.tsx`) backed by `POST /api/waitlist` to validate demand for a one-click Windows installer before building it:

- **Validation & abuse guards** — strict email normalization, optional use-case allowlist, bounded pain text, hidden honeypot, 4 KiB body cap, and a per-IP sliding-window limit (5 requests / 10 minutes, `429` + `Retry-After`).
- **Storage & delivery** — persists entries to `.data/waitlist.json` (capped at 500, best-effort on serverless) and forwards each signup to `NETPULSE_WAITLIST_WEBHOOK_URL` (Formspree/Zapier/Make/etc.) when set, otherwise to sendm8's email-in-URL relay for `NETPULSE_WAITLIST_EMAIL` (default `ilham@teknohere.com`; the first submission sends a one-time confirmation email from `notify@sendm8.com` and queued signups are delivered after confirmation; no-signup limit is 200 submissions/month).
- **Public demo guardrail** — `/api/waitlist` is the only marketing mutation allowed on hosted demo hosts (alongside the `/api/router` dry-run); all credential, router-apply and other mutating routes stay blocked.
- **Click tracking** — hosted landing page renders `LandingAnalytics` (`@vercel/analytics/next`) only when `VERCEL=1` or `NETPULSE_ENABLE_ANALYTICS=1`, with `beforeSend` filtering to URL path `/` only. Custom events: `windows_beta_cta_click` (`hero`, `nav`, `mobile_menu`), `windows_beta_waitlist_submit`, `windows_beta_waitlist_success`, `windows_beta_waitlist_error`. Email addresses are never included in analytics events; the self-hosted app, `/app`, `/demo` and API routes are filtered out.

### GitHub star CTA

Static `Star on GitHub` links (no live star count, zero third-party requests or CSP changes) point to `https://github.com/isklabs/netpulse` from the header pill, hero CTA, engineering-credibility section, mobile menu and footer. On the hosted landing page each click emits `github_star_click` with `location` = `header`, `hero`, `credibility` or `footer`.

![NetPulse Telemetry landing page — Signal Blueprint design](docs/screenshots/landing.png)

![NetPulse Telemetry dashboard with health score, KPI cards and RF channel spectrum analyzer](docs/screenshots/dashboard.png)

| Channel optimizer & 5 GHz strategy | Path diagnostics & router guide |
| --- | --- |
| ![5 GHz channel optimizer with regulatory profile and strategy](docs/screenshots/channel-optimizer.png) | ![Router configuration guide and path diagnostics](docs/screenshots/diagnostics.png) |

| Walk-test & RSSI heatmap | LAN device discovery |
| --- | --- |
| ![Zone RSSI walk-test and signal heatmap](docs/screenshots/walktest-heatmap.png) | ![Active LAN clients with baseline and trust status](docs/screenshots/lan-devices.png) |

---

## Quick start

```bash
npm install
npm run dev
# landing page:    http://127.0.0.1:3000
# live dashboard:  http://127.0.0.1:3000/app
# public demo:     http://127.0.0.1:3000/demo
```

`npm run dev` and `npm start` bind to `127.0.0.1` on purpose: saved WiFi keys are readable only through loopback, and the app should not expose OS tooling to the LAN. Open the dashboard from the machine running the server.

Production:

```bash
npm run build
npm start
```

Validation:

```bash
npm run typecheck
npm test
npm run build
# or run all release gates sequentially:
npm run verify:release
# verify README + landing test counts match the real Vitest suite:
npm run check:docs
```

Contributor workflow and the README/landing/demo sync checklist live in [`CONTRIBUTING.md`](CONTRIBUTING.md).

> This project was built and verified on Windows 11 with a live Intel Wi-Fi adapter. Windows uses `netsh`; Linux/macOS parsers are implemented but were not runtime-tested on those hosts.

### OS permission notes

| OS | Commands | Permission prompts |
| --- | --- | --- |
| Windows | `netsh wlan show interfaces`, `netsh wlan show networks mode=bssid`, `arp`, `ping`, `ipconfig`, `reg`, PowerShell | Enable **Settings → Privacy & security → Location → Let desktop apps access your location** so `netsh` exposes SSID/BSSID/channel data. Ensure `WlanSvc` is running. |
| Linux | `nmcli device wifi list --rescan yes` (fallback `iwlist`), `ip`, `resolvectl`, `arp`, `ping` | Run as a user in `netdev`, or `sudo setcap cap_net_admin+ep $(which nmcli)`. `iwlist`/`nmcli` may need root depending on distro. |
| macOS | `system_profiler SPAirPortDataType`, `wdutil info`, `route`, `scutil`, `arp`, `ping` | Location Services must be granted to Terminal/Node for SSID/BSSID visibility. `wdutil` BSSID fields may require `sudo`. |

The **Preflight** card and startup banner show exactly which tool/permission is missing and how to fix it. The app still works without hardware via **Demo Mode**.

---

## Reliability, local security & accuracy hardening

- **Loopback session token / CSRF guard** — the Edge middleware mints an ephemeral per-boot token and sets it as an `HttpOnly`, `SameSite=Strict` cookie on the first page load. Every API call must present the token; state-changing requests and sensitive reads (`passwords`, `lan-scan`, `security`, `history`, `report`, `router-apply`) also enforce loopback Host, `Origin` and `Sec-Fetch-Site` checks. DNS-rebinding and cross-site requests receive 403.
- **Password reveal confirmation** — saved WiFi passphrases require an explicit modal confirmation and auto-mask after 15 seconds; the parent state drops the plaintext on hide/auto-mask.
- **Crash-safe JSON stores** — all `.data/*.json` writes use a per-file in-memory queue, write to a randomized `.tmp`, `fsync`, then `rename`. Read-modify-write transactions prevent lost trend/history writes. Malformed/truncated JSON is quarantined as `<filename>.corrupt.<timestamp>.bak` and falls back safely. Trend retention is 7 days / 2,000 samples; history keeps 50 snapshots.
- **Production HTTP hardening** — `next.config.ts` applies `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`, and a strict Next-compatible `Content-Security-Policy` (no remote scripts, objects, or framing; `'unsafe-eval'`/WebSocket only in development) to every route. `/api/speed-diagnostics` adds a per-client sliding-window 429 guard with `Retry-After`, periodic expiry sweeps, and a 512-client key cap; the dashboard shows accessible rate-limit, offline, import-summary, and clear-history status banners (`role="status"` / `aria-live="polite"`), with keyboard focus moved to inline confirm/cancel controls and restored afterward.
- **Offline-first PWA** — `/manifest.webmanifest` (Next.js `app/manifest.ts`) and a lightweight production service worker (`/sw.js`) precache the app shell HTML, Next.js static chunks/styles/fonts, and read-only APIs (`/api/history`, `/api/trend`, `/api/diagnostics-history`, `/api/collector`, `/api/preflight`, `/api/connection-context`, `/api/report`) with network-first cache fallback. After one online visit users can reopen NetPulse while completely offline and still view cached history/trend comparisons and export CSV/JSON backups; `/api/stream` and mutations are never cached, and registration is skipped in development to avoid stale HMR chunks. All cache buckets carry a `VERSION` suffix (`netpulse-shell-v2`, `netpulse-static-v2`, `netpulse-api-v2`); the `activate` handler deletes any older `netpulse-*` buckets and claims clients so new deployments serve fresh assets immediately.
- **Health check** — unauthenticated `GET /api/health` returns `{ ok: true, storageBackend, timestamp }` with `Cache-Control: no-store` for uptime monitors and Vercel health checks; it bypasses the session-token middleware for GET/HEAD only and never triggers network probes.
- **Windows WiFi diagnostics** — `/api/preflight` and the Windows scanner detect disabled Location Services, powered-off/disabled radios, disconnected adapters and masked BSSIDs. Banners link directly to `ms-settings:privacy-location` / `ms-settings:network-wifi`.
- **Mesh & repeater roaming awareness** — SSE telemetry includes active BSSID, SSID, band and link speed; walk-test room samples store all of them. The UI shows BSSID transitions and a roaming count. **Export Heatmap PNG** renders the floorplan, coloured rooms, BSSID/band/link labels and legend onto a clean canvas.
- **Launcher & collector status** — `npm run start:open` (and `launch-windows.bat`) builds if `BUILD_ID` is missing, picks the next free loopback port, starts the server and opens the browser (`NETPULSE_NO_OPEN=1` disables the browser). `/api/collector` reports whether the 24h monitor is recording, last/next sample, last error and `.data/` disk usage, shown in the header and trend card.
- **Huawei automation hardening** — guaranteed logout before browser close, Huawei-specific lockout/already-logged-in login messages, ISP-locked field detection that blocks Apply, DFS guardrails with one-click CH 36/149 fallback, captured `previousConfig` + preview-token rollback flow, post-apply local channel/DNS verification, and screenshot TTL cleanup (1 hour) with **Delete Screenshots Now**.

---

## Feature map

1. **Live channel congestion & spectrum** — custom SVG lobes for 2.4 GHz (CH 1–13) and 5 GHz, hover tooltips with SSID/BSSID/RSSI/width/security, overlap detection and BSS-load awareness.
2. **Channel optimizer** — scores 1/6/11 at 20 MHz and legal 5 GHz blocks under a regulatory profile. Default `ID_CONSUMER_58` selects only Indonesian 5.8 GHz CH 149–165 at 80 MHz; `ID_INDOOR` allows CH 36–64 + 149–165; CH 100–144 is always excluded for Indonesia. DFS flagging remains for the global profile.
3. **Wi-Fi 6/6E/7 & security audit** — 802.11n/ac/ax/be detection, WPA2/WPA3/WEP/WPA1/WPS/open findings, grade A–F.
4. **Router guide + Playwright auto-apply** — brand-specific menus for ZTE, Huawei, FiberHome, TP-Link, Netgear, ASUS, Ubiquiti, MikroTik, Google Nest, Eero; tailored checklist; Huawei ONT (ISP firmware) auto-apply with encrypted credentials, dry-run preview, screenshots and a manual fallback. The legacy mock dry-run adapter remains available.
5. **LAN discovery** — bounded ICMP sweep (48 concurrent, 450 ms timeout) + `arp -a` merge, OUI vendor lookup, latency, random-MAC detection, persistent known-device baseline.
6. **SSE walk-test** — `/api/stream` streams RSSI, gateway/WAN RTT, jitter and loss; live multi-series chart.
7. **DNS benchmark** — system resolver vs Cloudflare 1.1.1.1, Google 8.8.8.8 and Quad9 9.9.9.9 via `dns.Resolver`.
8. **History & export** — snapshots in `.data/history.json`, before/after health comparison, Markdown/JSON report generation.
9. **Bufferbloat** — download/upload load-latency test against Cloudflare speed endpoints with A+/A/B/C/D/F grading and SQM advice.
10. **Interactive 2D heatmap** — upload a floorplan or draw room boxes, select a room, record live RSSI/gateway samples, colour-coded green/amber/rose zones, localStorage persistence.
11. **Auto router detection** — default gateway, gateway MAC/vendor, brand fingerprint from admin page, direct admin link.
12. **Threshold alerts** — loss > 2%, WAN RTT > 150 ms, gateway RTT > 20 ms, jitter > 15 ms, RSSI < -70 dBm, new LAN MAC; in-app toasts + optional Web Notifications.
13. **24-hour monitor** — lightweight ping/DNS sample every 30 min (configurable 5–180), peak-hour detection and degradation insight.
14. **Captive portal detector** — probes `connectivitycheck.gstatic.com/generate_204`, one-click login portal link.
15. **Public WiFi security** — open-link warning, evil-twin/lookalike SSID heuristics, gateway MAC drift (ARP spoofing signal), OS Public/Private profile, VPN/DoH checks.
16. **Cafe readiness** — STUN (UDP 19302), SSH/HTTPS/OpenVPN/PPTP port probes, upload speed + jitter, call/readiness verdict.
17. **Saved WiFi passwords** — Windows `netsh ... key=clear`, macOS Keychain, Linux NetworkManager; per-SSID reveal, never bulk-exposed.
18. **OS profile check** — Windows `Get-NetConnectionProfile` / registry fallback; warns on Private profile.
19. **VPN & DNS leak check** — active tunnel detection + DNS placement/DoH correlation; no false positives from disconnected TAP adapters.

---

## Architecture

```
src/
  app/
    page.tsx                 # renders the dashboard
    layout.tsx               # Inter + JetBrains Mono, dark theme
    api/
      preflight/  scan/  lan-scan/  speed-diagnostics/  stream/
      security/  router/  history/  report/  trend/  passwords/
  components/                # Header, KPI, Spectrum, tabs, diagnostics cards, UI kit
  hooks/                     # SSE stream, toasts, localStorage, dashboard controller
  lib/
    parsers/                 # netsh, nmcli, iwlist, macOS, arp (pure, tested)
    wifi-scanner.ts          # OS command orchestration
    network-info.ts          # gateway, DNS, profile, VPN, DoH, DNS-leak logic
    channel-scoring.ts       # overlap scoring + 2.4/5 GHz recommendations
    optimizer.ts             # health score, issues, full scan analysis
    security-audit.ts        # encryption/standards audit
    security-analysis.ts     # evil-twin heuristics (pure, tested)
    diagnostics.ts           # ping/DNS/captive/STUN/bufferbloat suite
    lan-scanner.ts           # LAN sweep + ARP merge
    router-guide.ts          # brand profiles + tailored guide
    router-adapter.ts        # mock + extensible ONT adapter interface
    router-automation/       # Playwright Huawei ONT automation, selectors, artifacts
    router-crypto.ts         # browser hybrid encryption (AES-GCM + RSA-OAEP)
    router-credentials.ts    # server-only ephemeral key + in-memory decrypt
    router-preview-store.ts  # single-use preview tokens (no credentials)
    router-post-apply.ts     # local channel/band + DNS post-apply verification
    local-security.ts        # loopback/token/origin/site checks
    middleware.ts            # HttpOnly session token + CSRF/DNS-rebinding guard
    data-stats.ts            # .data disk usage for collector status
    windows-permissions.ts   # Location Services / radio state diagnostics
    heatmap-export.ts        # canvas PNG export for walk-test heatmap
    roaming.ts               # BSSID transition / band summary helpers
    trend.ts / trend-monitor.ts / history-store.ts / report.ts / store.ts
    demo.ts / demo-extras.ts / types.ts
tests/                       # Vitest parser + scoring + audit tests
scripts/sse-probe.mjs        # dev utility to inspect the SSE stream
```

Data persists locally in `.data/` (gitignored): `history.json`, `trend.json`, `diagnostics.json`, `known-devices.json`, `gateway-baseline.json`. No cloud database or account is involved. Speed tests contact Cloudflare; DoH/ping/DNS traffic is normal network probing. Nothing else leaves the machine.

### Environment variables

Copy `.env.example` to `.env.local` (self-hosted) or configure the same keys in your Vercel project settings. Every variable is optional with a sensible default:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NETPULSE_DATA_DIR` | `.data` | Writable directory for JSON snapshots/trend/diagnostics/known devices |
| `NETPULSE_MEMORY_FALLBACK_MAX_FILES` | `32` | Max files kept in bounded memory fallback (FIFO eviction) |
| `NETPULSE_MEMORY_FALLBACK_MAX_BYTES` | `2097152` | Max total bytes kept in memory fallback (2 MiB) |
| `NETPULSE_TREND_INTERVAL_MINUTES` | `30` | Background 24h-monitor interval (5–180; in-process timer) |
| `NETPULSE_REVERSE_DNS` | `1` | Set `0` to skip reverse DNS during LAN scans |
| `NETPULSE_DIAGNOSTICS_MAX_RECORDS` | `500` | Max live diagnostics records retained (FIFO) |
| `NETPULSE_DIAGNOSTICS_MAX_BYTES` | `524288` | Max serialized diagnostics history bytes (512 KiB) |
| `NETPULSE_DIAGNOSTICS_RETENTION_DAYS` | `30` | Lazy retention window for live diagnostics records |
| `NETPULSE_DIAGNOSTICS_MAX_PER_MINUTE` | `12` | Per-client sliding-window cap for `/api/speed-diagnostics` (429 + `Retry-After`) |
| `NETPULSE_PUBLIC_DEMO` | `0` | Set `1` on a hosted deploy to serve the read-only synthetic `/demo` (forces Demo Mode, blocks saved credentials/router automation) |
| `NETPULSE_PUBLIC_DEMO_SECRET` | built-in fallback | Optional stable session-cookie secret for multi-instance public demo hosting |
| `NETPULSE_NO_OPEN` | `0` | Set `1` so `npm run start:open` / Windows launcher skips opening a browser |
| `ROUTER_GATEWAY_IP` | auto-detected | Optional server-side router admin gateway override in `.env.local` |
| `NEXT_PUBLIC_ROUTER_GATEWAY_IP` | auto-detected | Optional browser-visible gateway override; rebuild after changing |
| `ROUTER_BROWSER_PATH` | auto-detect Edge/Chrome | Playwright browser executable for Huawei ONT automation |
| `ROUTER_AUTOMATION_HEADLESS` | `1` | Set `0` to watch the Playwright automation in a visible browser |
| `ROUTER_APPLY_SETTLE_MS` | `4000` | Initial settle before reconnect polling (clamped 0–30 s) |
| `ROUTER_APPLY_POLL_MS` | `2000` | Reconnect poll interval while the WiFi adapter reassociates |
| `ROUTER_APPLY_POLL_TIMEOUT_MS` | `25000` | Maximum reconnect polling window (clamped 0–60 s) |
| `NEXT_PUBLIC_FIVEG_PROFILE` | `ID_CONSUMER_58` | Build-time fallback profile; runtime selector overrides it |

### Deployment modes: self-hosted vs Vercel

- **Self-hosted Node (recommended):** `npm run build && npm start` (or `npm run start:open` / `launch-windows.bat`) on the machine whose Wi-Fi and network you are analysing. Full fidelity works: native OS probes (`netsh`, `nmcli`, `wdutil`, `ping`, ARP), saved-network lookup, in-process 24h trend monitor, persistent `.data/` history, and Playwright Huawei ONT automation. Keep `NETPULSE_DATA_DIR` on a writable persistent disk; use the portable JSON export/import for backups. The server binds to `127.0.0.1` by design.
- **Vercel / serverless:** the Next.js UI builds and serves, but this app is intentionally loopback-only by default (Host + per-boot HttpOnly session cookie + Origin/Sec-Fetch-Site checks). For a hosted public demo, set `NETPULSE_PUBLIC_DEMO=1`: middleware allows non-loopback hosts only for demo-safe GET routes and the router dry-run (still requiring the session cookie, same-origin checks and CSP), `parseMode()` forces every API route to `demo`, and `/api/passwords`, `/api/router-apply` and `/api/security` mutations are blocked. The landing page lives at `/`, the public demo wrapper at `/demo`, and the local live dashboard at `/app`. Vercel's filesystem is ephemeral/read-only: storage automatically falls back to the bounded in-memory store (`NETPULSE_MEMORY_FALLBACK_*`) and resets on cold starts, background trend timers do not survive invocations, and OS commands / Playwright browsers are unavailable. Live hardware diagnostics and router tooling require a persistent self-hosted Node host/VPS.

### Local launcher

- `npm run start:open` builds only when `.next/BUILD_ID` is absent, finds the next free port starting at 3000, starts `127.0.0.1`, prints the URL and opens the browser.
- Windows users can double-click **`launch-windows.bat`**.
- Screenshot/trend collector status and `.data/` disk size are shown in the header and trend card.

### Connection context, hotspot guardrails & wired mode

NetPulse classifies every live session before showing router tools:

| Context | Detection | Behavior |
| --- | --- | --- |
| `ios-hotspot` | `172.20.10.0/24` gateway or Apple BSSID | Preview/Apply blocked unless Advanced override; iPhone guide card |
| `android-hotspot` | `192.168.43.1`, `192.168.137.1`, common USB tether ranges | Preview/Apply blocked until advanced; channel notice |
| `wired-or-usb` | Valid gateway but no active Wi-Fi scan interface | “USB Tethering / Wired Mode”; Wi-Fi tabs, scan, spectrum and heatmap disabled; ping/jitter/DNS/bufferbloat/trend stay available |
| `router` | Standard private gateway with active Wi-Fi | Normal channel planning and auto-apply flow |

`connectionContext` is returned by `/api/scan`, `/api/router`, `/api/router-apply`, `/api/speed-diagnostics`, and `/api/connection-context`. The backend and UI share the same guard (`routerAutomationGuard`), so a crafted request cannot bypass the iPhone-hotspot block.

Additional connection-awareness features:

- **Subnet precision:** only `172.20.10.0/24` (or Apple BSSIDs) maps to `ios-hotspot`; other `172.16.0.0/12` gateways such as `172.20.1.1` stay `router` (or `wired-or-usb` when no Wi-Fi scan interface is available).
- **Automatic switch detection:** a lightweight `/api/connection-context` check runs on window focus, `online`, `visibilitychange`, and every 15s while visible. Newer checks abort in-flight requests with `AbortController`, failures use jittered exponential backoff, and disconnected/empty states must persist 2s before updating state. Gateway/kind changes update the header badge, invalidate any open Router Auto-Apply preview token, and show an info toast.
- **Adaptive guidance:** the guide card switches between iPhone/iOS, Android hotspot, and USB/wired tethering tips.
- **Context tagging & comparison:** diagnostics records and 24h trend samples store `connectionKind` + `gatewayIp`; the Diagnostics tab compares average RTT, jitter, loss and bufferbloat grade across connection types with a `1h` / `24h` / `7d` selector, a compact **Network health** strip (average latency, average jitter, latency/jitter variance, stability label, and a subtle warning badge when the latest live probe latency exceeds `2×` the historical baseline), JSON report download (with portable raw history records), **Import JSON** restore (strict schema v1 check, 2 MiB cap, max nesting depth rejection, dangerous-key stripping for `__proto__`/`constructor`/`prototype`, strict finite/non-negative numeric validation, label/gateway sanitization, timestamp+context dedupe, secure loopback POST, cross-tab refresh, and a restore/duplicate/invalid summary banner), RFC-4180 CSV export, and a local-vs-ephemeral persistence badge. Live mode strictly excludes demo-tagged samples.
- **Durable storage & live-probe cancellation:** startup sweeps remove stale `.tmp` files older than 5 minutes, read-only/permission write errors (EROFS/EACCES/EPERM) fall back to a bounded in-memory process store, and diagnostics history is serialized, atomically renamed, auto-pruned after `retentionDays` (default 30) lazily on writes, and capped at configurable records/bytes (default 500 / 512 KiB) with FIFO eviction. `atomicWriteFile()` serializes concurrent writes per file path through an in-memory promise queue; malformed/truncated local JSON is quarantined to `<filename>.corrupt.<timestamp>.bak` and `readStore()` recovers with the empty default. When live diagnostics are recorded in `memory-fallback` and not yet exported, the dashboard tracks `hasUnexportedLiveData` and attaches a `beforeunload` warning until CSV/JSON export or history clear. Every live speed/latency probe runs behind an `AbortController` capped at 15 seconds per probe; the Path Diagnostics card exposes **Cancel test** to abort in-flight probes and reset loading state immediately. `/api/speed-diagnostics` enforces a per-client sliding-window rate guard (`NETPULSE_DIAGNOSTICS_MAX_PER_MINUTE`, default 12) returning `429` with `Retry-After`, with periodic expiry sweeps and a hard 512-client key cap. Trend and diagnostics payloads expose `storageBackend` (`local-disk` / `memory-fallback` / `demo`), CSV exports include a UTF-8 BOM plus formula-prefix sanitization, cross-tab `BroadcastChannel`/`localStorage` events refresh comparisons, and the DELETE history route requires loopback Host/XFF checks, matching Origin/Referer, `X-Requested-With: XMLHttpRequest`, and explicit confirmation.

### Portable gateway resolution (public-repo safe)

NetPulse never assumes a specific home subnet. Router admin/auto-apply targets are resolved in this order:

1. Explicit gateway entered in the Huawei Auto-Apply modal.
2. `ROUTER_GATEWAY_IP` / `NEXT_PUBLIC_ROUTER_GATEWAY_IP` from `.env.local`.
3. Live OS default gateway (`ipconfig`, `ip route`, macOS route).
4. `192.168.1.1` only when no gateway can be detected (offline fallback).

The modal offers a datalist plus one-click presets (`192.168.1.1`, `192.168.0.1`, `192.168.100.1`, `192.168.18.1`) and the OS-detected IP. Only RFC1918 addresses are accepted; public hosts are rejected to prevent SSRF. `.env.local` and `.env*.local` are gitignored. `ROUTER_GATEWAY_IP` is read by the server at runtime; `NEXT_PUBLIC_ROUTER_GATEWAY_IP` is inlined by Next.js, so rebuild after changing the public variant.

Huawei ONT auto-apply uses `playwright-core` with the system Edge/Chrome. If neither browser is installed, run `npx playwright install chromium` and optionally set `ROUTER_BROWSER_PATH`. The 24h monitor runs inside the Node server process. For 24/7 coverage keep `next start` (or the dev server) running; serverless platforms do not preserve intervals or the local JSON store.

The Playwright context disables TLS verification **only** for validated private RFC1918/loopback ONT gateways (many Huawei ONTs redirect `http://` to a self-signed `https://` portal). Every preview/apply runs inside `try/finally` with an explicit Huawei logout attempt, including after unexpected navigation errors; navigation failures add a `navigation-diagnostic` step to the run log. After a successful apply, NetPulse waits 4 s and then polls the local adapter every 2 s for up to 25 s until a BSSID/SSID reassociation appears, then compares the negotiated channel, width, RSSI, link speed and DHCP DNS lease against the plan. DFS guardrails follow the active profile: consumer/strict profiles block CH 52–144 entirely and only offer CH 149 (80 MHz) or CH 157 (40 MHz); `ID_INDOOR` allows CH 52–64 with a CAC warning and offers CH 36/149; `GLOBAL` allows the full DFS band with a CAC warning.

Before entering credentials you can run the password-free **Test Gateway Reachability** probe. After Preview captures the router's existing values, **Download Config Backup (.json)** saves a permanent local record of the previous/planned channel, width and DNS settings. The backup builder is explicit and tested to exclude credentials, preview tokens, screenshot URLs and encryption material.

### Indonesia 5 GHz channel profile

The optimizer defaults to `ID_CONSUMER_58`, matching Indonesian consumer/ISP CPE profiles that expose only **5.8 GHz CH 149–165**. It never selects **CH 100–144 (5470–5725 MHz)**, which is not permitted for Indonesian Wi-Fi. The 5 GHz strategy card has a **runtime profile selector** persisted in `localStorage`, so you can switch profiles without rebuilding; the channel, width, spectrum highlight, router plan and Huawei preview all re-score immediately.

| Profile | Legal channels | 80 MHz blocks | Notes |
| --- | --- | --- | --- |
| `ID_CONSUMER_58` (default) | 149, 153, 157, 161, 165 | 149 (149–161) | CH 165 is 20 MHz-only; DFS 52–144 blocked |
| `ID_58_STRICT` | 149, 153, 157, 161 | 149 (149–161) | Excludes CH 165 for ISP ONTs that hide/reject it |
| `ID_INDOOR` | 36–64, 149–165 | 36, 52, 149 | CH 52–64 allowed with DFS CAC warning; 100–144 blocked |
| `GLOBAL` | full UNII-1/2/3 | 36, 52, 100, 116, 132, 149 | DFS 52–144 allowed with CAC warning |

The 5 GHz scorer evaluates 80, 40 and 20 MHz candidates. When a strong neighbour (**RSSI ≥ -68 dBm**) overlaps the 80 MHz block, it steps down to a clean 40 MHz pair (149–153 or 157–161) or a 20 MHz channel (CH 165 under `ID_CONSUMER_58`, or the least-congested 149–161 channel under `ID_58_STRICT`) and explains why in the rationale. `NEXT_PUBLIC_FIVEG_PROFILE` remains only the build-time fallback when no runtime choice has been saved.

Regulatory nuance (Permenkominfo No. 2/2023): 5150–5350 MHz (CH 36–64) is legally allowed **indoors** at max 200 mW EIRP and up to 160 MHz; 5725–5825 MHz (CH 149–165) is allowed indoors (200 mW / 80 MHz) and outdoors with tighter 20 MHz limits. Some consumer ONT/ISP firmware hides the low band even though it is legal at low power. Use `ID_INDOOR` only if your router exposes CH 36–64 and operates indoors at compliant power.

---

## API reference

| Route | Method | Description |
| --- | --- | --- |
| `/api/preflight?mode=live\|demo` | GET | Tools, adapter, Location/WLAN service, privilege checks |
| `/api/scan?mode=…&profile=ID_CONSUMER_58` | GET/POST | Native scan + gateway + optimization report |
| `/api/connection-context?mode=live` | GET | Lightweight connection-context check without triggering an RF scan |
| `/api/lan-scan?mode=…` | GET/POST | LAN sweep; POST `{action:"trust",mac}` updates baseline |
| `/api/speed-diagnostics?mode=…&quick=1&full=1` | GET/POST | Pings, DNS benchmark, captive portal, STUN/ports, bufferbloat |
| `/api/stream?mode=…&interval=2500` | GET SSE | Live telemetry frames + threshold alerts |
| `/api/security?mode=…` | GET/POST | Public WiFi audit; POST `{action:"reset-mac"}` |
| `/api/router?mode=…&profile=ID_CONSUMER_58&gateway=192.168.1.1` | GET/POST | Gateway/brand/guide; POST dry-run adapter + profile |
| `/api/router-apply` | GET/POST | Huawei ONT password-free reachability, Playwright probe/preview/apply; encrypted credentials, single-use preview token, local screenshot artifacts |
| `/api/history` | GET/POST/DELETE | List/compare, save snapshot, delete snapshot |
| `/api/report?format=markdown\|json&id=…&mode=…` | GET | Downloadable report (on-demand if no snapshot) |
| `/api/trend?mode=…` | GET/POST | 24h samples; POST runs a check immediately |
| `/api/collector?mode=live` | GET | Background collector state, last/next sample, `.data` disk usage |
| `/api/diagnostics-history?mode=live` | DELETE | Clear live local diagnostics history (requires loopback Host/XFF, matching Origin/Referer, `X-Requested-With: XMLHttpRequest`, and `{confirm:true}`) |
| `/api/passwords?mode=…` | GET/POST | Saved profile list; POST `{name}` reveals one key |
| `/api/waitlist` | POST | Windows desktop beta waitlist signup (validated, rate-limited, persisted locally, forwarded to sendm8/webhook; allowed on public demo only for POST) |

All route handlers are `runtime = 'nodejs'` (child_process, dgram, dns) and `dynamic = 'force-dynamic'`.

---

## Testing

```bash
npm test
```

Current suite: **127 tests / 24 files** (including Playwright-driven E2E tests), covering:

- Windows `netsh` networks + interface parsing (BSSID blocks, BSS Load, inferred width, security)
- Linux `nmcli` escaped-colon terse parsing and `iwlist` cells
- macOS `system_profiler` + `wdutil` parsing
- ARP (Windows + Unix), OUI lookup and gateway MAC extraction
- Windows/Unix ping parsing, loss and jitter
- Channel overlap scoring, 2.4 GHz non-overlap recommendations, DFS penalty, 5 GHz 80/40/20 MHz selection
- Indonesia 5.8 GHz/indoor regulatory profiles: CH 100–144 excluded, 149–165 consumer selection, strict CH 149–161 and CH 165 rejection
- Congestion-aware 80 → 40/20 MHz fallback under strong (≥ -68 dBm) neighbours, runtime profile override precedence
- Own-BSSID exclusion prevents the connected router from triggering a false 80 → 20 MHz downgrade
- Portable gateway precedence (UI > env > OS > fallback), RFC1918 validation, common presets
- Secret-free router config backup JSON (no credentials, preview tokens, screenshot URLs or encryption material)
- Connection context classifier: iOS `172.20.10.0/24`, Apple BSSIDs, Android/Windows hotspots, wired/USB mode, router guard, non-hotspot `172.20.x.x`/`172.16.0.1` router precision, multi-context trend comparison aggregation
- Health-score interpolation, issue engine, security audit, evil-twin heuristics, 24h trend peak detection
- Hybrid credential encryption/decryption, plan validation, Huawei `<option>` matching, preview-token single use
- Playwright Huawei fixture: login, 2.4G/5G channel + width, DHCP DNS apply, logout, screenshots, locked fields, no credential leakage
- Playwright portability lifecycle E2E: live diagnostics recording, beforeunload guard activation/reset, JSON export, secure clear, and import restore; security headers on page/API responses; keyboard focus on inline clear confirmation; rate-limit status; offline badge/probe disable/restore; dedicated offline simulation test toggling `context.setOffline(true/false)` with manifest/service-worker delivery and zero console errors on recovery; PWA manifest/service-worker asset tests; network health summary/anomaly threshold unit tests
- Atomic JSON store concurrency, malformed-file recovery, snapshot/trend retention, concurrent diagnostics-history atomic writes, live/demo comparison isolation, 1h/24h/7d time-window filtering, strict import sanitization/numeric validation, probe timeout/cancellation, rate-limiter memory hygiene
- Local token/Origin/Sec-Fetch-Site CSRF + DNS-rebinding checks
- Windows Location/radio state classification, BSSID roaming summaries, rollback plan generation, reconnect-aware post-apply polling, artifact TTL cleanup

### Honest limitations

- Channel width and PHY standard are not exposed by every OS command (`netsh` reports standard but not width for neighbours; `nmcli` reports neither). Widths are conservatively inferred and marked `*` in the UI. macOS has the richest metadata via `system_profiler`.
- Windows locale support: SSID/BSSID anchors are locale-agnostic, but some field labels and password key labels rely on English plus a set of known translations. Extend `src/lib/parsers/netsh.ts` / `saved-networks.ts` for additional locales.
- Live writes to routers are intentionally disabled in the legacy mock template. The separate Huawei Playwright adapter can write, but only after a successful preview, explicit confirmation and a single-use token. It requires the actual router credentials, uses system Edge/Chrome, and may fail on firmware revisions with different selectors — it then returns screenshots, logs and a manual checklist.
- WiFi keys are held only in the modal/browser memory and decrypted server-side in memory per request; nothing is persisted. The app and `/api/passwords`, `/api/router-apply` are loopback-only.
- Router credentials never appear in logs, screenshots or API responses; automated screenshots start after login and never capture the filled password field.
- Huawei automation attempts an explicit logout and logs the result; firmware still limits concurrent sessions, so a failed logout requires waiting 2–5 minutes.
- Router screenshots are deleted automatically after one hour and can be purged immediately from the execution log. Run records contain no credentials.
- The session-token middleware means direct `curl`/API use requires first loading `/` and reusing the `netpulse_local_session` cookie. `scripts/sse-probe.mjs` demonstrates this.
- The 24h monitor requires the server process to stay alive; a sleeping laptop pauses sampling.
- Offline PWA history/trend viewing depends on data cached during at least one prior online visit (service worker registered in production builds); mutations such as import/clear and live probes still require the local server and connectivity.
- LAN discovery can only see devices that answer ICMP or appear in ARP; client-isolated cafe networks hide peers by design.
- Router admin brand fingerprinting depends on the local admin page being reachable over HTTP and fingerprintable.

---

## Design fidelity

`design-reference.html` is kept as the original visual reference. Design tokens (surface `#0B0F17`, container `#111827`, borders `border-white/10`, emerald/amber/rose/cyan semantics, 6/8/12/16 px radii, Inter + JetBrains Mono, mono tabular metrics) are replicated in `tailwind.config.ts`. The header, four KPI cards, spectrum analyzer, five-tab structure and card density follow the reference; diagnostics extend it with router, security, DNS, trend, history and preflight cards.

The public **Signal Blueprint** landing page (`/`) and `/demo` shell use a light editorial-technical system (warm paper `#F4F1EA`, ink `#121417`, electric indigo `#4B4BFF`, signal lime `#C9F158`, Space Grotesk + Inter + JetBrains Mono) with tokens prefixed in `tailwind.config.ts` so the dark dashboard theme stays untouched.

---

## License

[MIT](LICENSE) © 2026 ISK Labs


