# playgate

> Self-serve Google Play **internal testing** tester enrollment, in a single Cloudflare Worker.
> Drop a one-line `<script>` on your marketing site and stop manually adding emails to your tester list.

[🇨🇳 中文](./README_zh.md) · [💝 Donate](#-donate)

---

## Why

Google Play internal testing requires testers to be on a list before they can install. Doing this by hand is tedious:

1. User emails you their Gmail.
2. You log in to Play Console, add them to the tester list.
3. You email them the opt-in URL.
4. They finally install.

**playgate** turns this into one click for the user, zero clicks for you:

```
User clicks "Apply for beta" → modal pops up → user enters Gmail
        ↓
Cloudflare Worker → adds email to a Google Group (which is configured as the tester list)
        ↓
Modal shows the Google Play opt-in URL → user installs
```

Because the API only exposes Google Groups (not individual emails) for tester management, playgate uses a **Workspace Group** as the source of truth. A Service Account with domain-wide delegation calls Directory API to add members.

## Features

- ✅ Single Cloudflare Worker, deploys in minutes
- ✅ One config variable (`APPS_JSON`) supports multiple apps
- ✅ Drop-in `<script src="https://your-worker/widget.js">` widget — no framework required
- ✅ KV-based 24h same-email rate limiting (built-in)
- ✅ Optional Cloudflare Turnstile for human verification
- ✅ "Already a member" → returns the same opt-in URL, no duplicate API calls
- ✅ CORS lock-down per app (allowed origin is part of each app's config)
- ✅ Light/dark theme, English/中文 widget UI auto-detected from `<html lang>`

## Architecture

```
┌──────────────────────┐         ┌─────────────────────────────┐
│  Your Website        │         │  playgate (Cloudflare Worker) │
│                      │ fetch  │  POST /apps/:id/apply         │
│ [Apply for beta] ───▶│ ──────▶│  ├─ origin allowlist          │
│   <script .../>      │         │  ├─ KV rate-limit (24h)        │
│                      │◀───────│  ├─ Directory API insert       │
│ Modal: shows URL     │  resp  │  └─ returns opt-in URL          │
└──────────────────────┘         └─────────────────────────────┘
                                              │
                                              ▼
                            Google Workspace Group ── auto-syncs ──▶ Play Console tester list
```

## Setup

### 1. Google Cloud + Workspace

You need a **Google Workspace** account (any tier) — required because Service Account domain-wide delegation only works on a Workspace domain.

#### Service Account

1. Open [Google Cloud Console](https://console.cloud.google.com/) — create or pick a project.
2. **APIs & Services** → enable **Admin SDK API**.
3. **IAM & Admin** → **Service Accounts** → **Create service account** (name it e.g. `playgate-sa`).
4. Open the new SA → **Keys** tab → **Add key** → JSON → save the file. This is your `GOOGLE_SA_KEY_JSON`.
5. SA → **Details** tab → enable **domain-wide delegation** → copy the **OAuth Client ID**.

#### Authorize the SA in Workspace

6. Open [Workspace Admin Console](https://admin.google.com/) (must be a domain super-admin).
7. **Security** → **Access and data control** → **API controls** → **Manage Domain Wide Delegation** → **Add new**.
8. Paste the Client ID from step 5. Add scope:
   ```
   https://www.googleapis.com/auth/admin.directory.group.member
   ```
9. **Authorize**.

#### Tester Group

10. Create a Google Group (Workspace Admin → Groups, or [groups.google.com](https://groups.google.com)) — e.g. `myapp-testers@yourdomain.com`. Allow it to receive email from external senders is not required; it's just a container.
11. In **Play Console** → **Internal testing** → **Testers** → add the Group's email as a tester list. Save.
12. Copy the **opt-in URL** from the same page — that's the link your testers will use after being enrolled.

### 2. Cloudflare Worker

Prereqs: a Cloudflare account, [`pnpm`](https://pnpm.io), [`wrangler`](https://developers.cloudflare.com/workers/wrangler/install-and-update/).

```bash
git clone https://github.com/TNT-Likely/playgate
cd playgate
pnpm install
pnpm wrangler login
```

Create the KV namespace and copy its ID into `wrangler.toml`:

```bash
pnpm wrangler kv namespace create PLAYGATE_KV
# update wrangler.toml: kv_namespaces[].id = "<the id printed above>"
```

Set the secrets (one-time):

```bash
pnpm wrangler secret put GOOGLE_SA_KEY_JSON         # paste the entire JSON
pnpm wrangler secret put GOOGLE_DELEGATED_USER       # admin@yourdomain.com
pnpm wrangler secret put APPS_JSON                   # see below
# Optional:
pnpm wrangler secret put TURNSTILE_SITE_KEY
pnpm wrangler secret put TURNSTILE_SECRET
```

`APPS_JSON` example:

```json
{
  "myapp": {
    "name": "My App",
    "groupEmail": "myapp-testers@yourdomain.com",
    "optInUrl": "https://play.google.com/apps/internaltest/4700XXXXXXXX",
    "origin": "https://myapp.example.com",
    "successMessage": "You're in! Open the link in Google Play to install."
  }
}
```

### 3. Deploy

You have two options:

**A. Cloudflare Dashboard (recommended for set-and-forget):** Create a Worker in the dashboard, point it at your GitHub repo, and Cloudflare will auto-deploy on every push to `main`. No CI to maintain.

**B. Manual deploy:**

```bash
pnpm wrangler deploy
```

Either way, the Worker is reachable at `https://playgate.<your-account>.workers.dev` (or your custom domain).

### 4. Embed on your site

Add one line in your HTML `<head>`:

```html
<script src="https://playgate.example.com/widget.js" defer></script>
```

And mark up the trigger button:

```html
<button data-playgate-app="myapp">Apply for beta</button>
```

Done. Clicking the button opens the modal, the user submits, and they get the opt-in URL back.

> **Origin enforcement**: requests from origins not matching `apps.<id>.origin` are rejected with `origin_not_allowed`. Make sure the script is loaded from the same site you configured.

## API reference

```
POST /apps/:appId/apply
  body: { email: string, turnstileToken?: string }
  resp 200: { ok: true, optInUrl: string, message: string }
       400: { ok: false, error: 'invalid_email' | 'turnstile_failed' | 'origin_not_allowed' }
       404: { ok: false, error: 'unknown_app' }
       429: { ok: false, error: 'rate_limited' }
       502: { ok: false, error: 'upstream_failed' }

GET  /widget.js                 # embeddable JS
GET  /healthz                   # 200 ok
```

Behavior notes:

- Email already a member of the Group → **success** (Directory API 409 treated as ok).
- Same email submits within 24h → `rate_limited`.
- Email previously enrolled → returns the opt-in URL immediately, no Google API call.

## Local development

```bash
pnpm wrangler dev
curl -X POST http://localhost:8787/apps/myapp/apply \
     -H 'content-type: application/json' \
     -H 'origin: https://myapp.example.com' \
     -d '{"email":"test@gmail.com"}'
```

For Turnstile testing locally, use the always-pass test token `XXXX.DUMMY.TOKEN.XXXX` and the test secret/site key from [Cloudflare's docs](https://developers.cloudflare.com/turnstile/troubleshooting/testing/).

## Out of scope (v1)

- iOS TestFlight — public links already do this job.
- Closed/Open testing tracks — the API path is the same; just configure your Group there instead of internal.
- Admin UI — manage via env vars and KV directly.

---

## 💝 Donate

### Why your support matters

playgate is free and open source with no ads, no paid features, no telemetry. The author maintains a small family of open-source apps (BeeDNS, BeeCount, ...) and the running costs aren't trivial:

- 📱 Apple Developer Account renewal — ~$99/year
- ☁️ Lightweight cloud server (for ICP filing) — ~$11/year
- 🤝 Google Play Developer Account — $25 one-time

Donations go directly to keeping these things alive.

### How to donate

#### 🌍 International

- **PayPal**: <https://paypal.me/sunxiaoyes>

#### 🇨🇳 China

<details>
<summary>Alipay / WeChat Pay QR codes</summary>

| Alipay | WeChat Pay |
|:---:|:---:|
| ![Alipay](docs/donate/alipay.png) | ![WeChat Pay](docs/donate/wechat.png) |

</details>

#### 🪙 Cryptocurrency

- **USDT (TRC20)**: `TKBV69B2AoU67p3vDhnJUbMJtZ1DxuUF5C`
- **Binance**:

<details>
<summary>Binance QR code</summary>

![Binance](docs/donate/binance.png)

</details>

> 💡 Already donated? [Open an issue](https://github.com/TNT-Likely/playgate/issues/new) and I'll add you to the supporter list.

## License

MIT
