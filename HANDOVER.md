# Tangem Wallet Command — handover

Short brief for another agent (or a person) continuing this project, including at the Tangem Build MCP Workshop. The dashboard is a **wallet-only** command centre on top of the Tangem MCP. It never holds keys, never signs, and never moves funds on its own.

This file is generic: it names no people, no machines, no API keys, and no secrets.

For the 28 November 2026 checkpoint (what already works after the workshop, including the first real Express ETH → BTC swap on 26 November, fees, known MCP quirks, and a 2027 competition head-start list), see **STATUS.md**.

## What it is

A local Node server plus a vanilla HTML/CSS/JS frontend (no build step). Demo mode runs offline with a clearly labelled **sample wallet**. Live mode talks to `https://mcp.tangem.org/mcp` after the user signs in with the Tangem app (QR). An optional DeepSeek / OpenRouter agent can write a report from the same snapshot.

**Every swap or transfer is a draft or a request.** Approval happens in the Tangem app, on the card.

## How to run and restart

Requires Node.js 18.17+.

```bash
cd tangem-dashboard          # or the clone of tangem-wallet-command
./start.sh                   # npm install on first run, then serves http://127.0.0.1:8787
# or:
NO_OPEN=1 node server/index.js
```

- Binds to **127.0.0.1** only, default **port 8787**. Override with `PORT=9000`.
- `NO_OPEN=1` skips auto-opening a browser (useful on a machine already showing the page).
- `./start.sh --mock` rehearses Live against a local mock MCP (`TANGEM_MCP_MOCK=1`).
- On the workshop laptop the usual log path is `/tmp/tangem-dashboard.log`. Start with:

```bash
# stop whatever is on 8787, then:
cd ~/Desktop/tangem-dashboard
NO_OPEN=1 nohup node server/index.js >> /tmp/tangem-dashboard.log 2>&1 &
```

- `.env` is gitignored and should stay `chmod 600`. Never print its values into a log, a chat, or a commit.
- After a code drop, restart the Node process so it picks up `public/` and `server/` changes (static files are served live; server-side changes need a restart). Reload the browser tab.

Sanity checks after a restart:

```bash
curl -sS http://127.0.0.1:8787/api/prices?symbols=BTC,ETH
curl -sS http://127.0.0.1:8787/api/agent/status   # should show provider + hasKey true/false, never the key
curl -sS http://127.0.0.1:8787/api/live/status
```

## Architecture

```
Browser (public/index.html + app.js + styles.css)
    ⇄  JSON API on 127.0.0.1:8787   (server/index.js)
            ├─ adapter.js        snapshot normalisation, tool roles, Express history
            ├─ fees.js           public-RPC network gas + estimated provider spread
            ├─ mcp-client.js     MCP SDK, direct CIMD+PKCE transport (default) or mcp-remote
            ├─ tangem-oauth.js   CIMD client_id, PKCE, token store, authed fetch
            ├─ tangem-actions.js prepare-swap / prepare-send / check-intent (writes only on confirm)
            ├─ agent.js          DeepSeek / OpenRouter / sample report, auto-report
            └─ market.js         CoinGecko prices (Binance public ticker fallback) + DeFiLlama yields
```

- Frontend has no bundler. Edit `public/` and refresh.
- Demo snapshot: `server/sample-data.js`.
- Auto-report only runs while the dashboard page is open (the UI heartbeats a fresh snapshot every 60 seconds; stale context is skipped).

## File map

| Path | Role |
|---|---|
| `public/index.html` | Shell: splash, ticker, header stats, chips, tabs, tab mounts, info popover, modal |
| `public/app.js` | All UI: enrichment, health/guardian/rebalance, ticker poll, info popovers, agent history |
| `public/styles.css` | Crossfire-inspired dark theme. Fonts: Inter + JetBrains Mono in `public/fonts/` |
| `public/logo.svg` | Wordmark / favicon |
| `server/index.js` | HTTP server, static files, all `/api/*` and `/oauth/*` routes |
| `STATUS.md` | 28 Nov 2026 checkpoint: what works, quirks, 2027 ideas, how to run |
| `server/adapter.js` | **Tangem field mapping.** Discovers tools and normalises balances, activity, addresses into a `WalletSnapshot`. Aliases live here. `get_tokens` has no amounts — `transactions__get_balances` supplies them. |
| `server/fees.js` | Payin receipt gas (`gasUsed * effectiveGasPrice`) from public Ethereum RPCs, plus an estimated provider spread. Cache: `logs/fee-cache.json`. |
| `server/mcp-client.js` | Connect / disconnect / call tools. Default transport is `direct`. |
| `server/tangem-oauth.js` | CIMD + PKCE, token file `~/.tangem-dashboard/oauth-tokens.json` (0600) |
| `server/market.js` | `/api/prices` (60s cache) and `/api/yields` |
| `server/agent.js` | Provider pick, prompt, JSON validation, report store `.tangem-local/agent-reports.json` |
| `server/make-cimd.js` | `npm run cimd -- <https-url> [port]` rewrites the metadata document |
| `cimd/client-metadata.json` | Source CIMD. GitHub Pages serves a copy from `docs/client-metadata.json` |
| `docs/client-metadata.json` | **Do not change casually** — Pages URL is the live `client_id`. Bytes must match `client_id`. |
| `docs/screenshots/` | README gallery |
| `tangem-map.json` | Optional pin of tool names (gitignored). Written from the MCP console. |
| `.env` / `.env.example` | Secrets and optional flags. `.env` is never committed. |
| `logs/` | Gitignored. After a live connect: `logs/tools.json`, `logs/raw-<tool>.json` |
| `.tangem-local/` | Gitignored local state (agent reports). |

## Tangem field mapping (when Live tools look wrong)

1. Connect Live and open **MCP console**. Confirm tool count > 0.
2. Inspect `logs/tools.json` (names and schemas) and `logs/raw-*.json` (raw responses).
3. Adjust `server/adapter.js` (role discovery, field aliases, `normaliseAssets` / `normaliseActivity`). Prefer aliases over hard-coded tool names.
4. If a name is confirmed, pin it in `tangem-map.json` from the console (**Save mapping**) so it survives a restart. That file is gitignored — do not commit real wallet data if you copy one.
5. Still blocked? **MCP console → Import JSON**: paste a snapshot from an already-connected AI client.

## Live sign-in (CIMD)

Tangem’s authorization server has **no dynamic client registration**. The app identifies itself with a Client ID Metadata Document: the `client_id` is an HTTPS URL that serves a public JSON file, byte-for-byte.

Hosted document (GitHub Pages):

`https://cryptoct01.github.io/tangem-wallet-command/client-metadata.json`

Start with:

```bash
TANGEM_CLIENT_METADATA_URL=https://cryptoct01.github.io/tangem-wallet-command/client-metadata.json ./start.sh
```

Or set the same variable in `.env`. Then **LIVE → Connect**. A Tangem QR page should open; scan it in the Tangem app (recent versions), pick one wallet, tap Connect.

If sign-in fails:

- Confirm Pages still returns **200** and that the JSON matches `docs/client-metadata.json` exactly.
- Do not rotate `client_id` / redirect URIs without regenerating the document (`npm run cimd -- <url> 8787`) and updating **both** `cimd/` and `docs/`, then pushing so Pages rebuilds.
- Tokens live in `~/.tangem-dashboard/` — delete that file to force a fresh login.
- Fallback: Demo mode, or Import JSON.

Redirect is `http://127.0.0.1:8787/oauth/callback`. The server must be on 8787 (or the port written into the CIMD).

## Agent config (names only)

Keys are read **only** from the environment or `.env`. Never commit `.env`, never echo values.

| Variable | Purpose |
|---|---|
| `DEEPSEEK_API_KEY` | Direct DeepSeek (`api.deepseek.com`). Preferred if both keys exist. |
| `DEEPSEEK_MODEL` | Optional. Default `deepseek-chat` (or `deepseek-reasoner`). |
| `OPENROUTER_API_KEY` | OpenRouter (`openrouter.ai`). |
| `OPENROUTER_MODEL` | Optional. Default `deepseek/deepseek-chat`. |
| `AGENT_PROVIDER` | Set to `openrouter` to prefer OpenRouter when both keys are set. |

No key → the Agent tab produces a labelled **SAMPLE** report from local data. After changing `.env`, restart the server. `GET /api/agent/status` should show `hasKey: true` and the provider name.

## Night-of checklist

- [ ] `node` is on PATH; `~/Desktop/tangem-dashboard` is the latest copy.
- [ ] `.env` is present, mode 600, and is **not** in git. Confirm `/api/agent/status` has `hasKey: true` if a model should be used.
- [ ] Server up on **8787**, log going to `/tmp/tangem-dashboard.log`. Open http://127.0.0.1:8787 and enter the cockpit.
- [ ] Demo tab loads: sample chip visible, ticker shows CoinGecko (or Binance) prices and an “updated Xs ago” chip, health score appears, no console errors.
- [ ] Agent: Scan now returns a report (real model or labelled SAMPLE). History rows are clickable.
- [ ] Info “i” buttons open and close with Esc.
- [ ] Live: `TANGEM_CLIENT_METADATA_URL` is set; Connect opens the QR page. If it does not, stay on Demo and use Import JSON rather than debugging in front of an audience.
- [ ] After a real Live connect, the header control should read **Wallet connected · HOT** (glowing green, pulsing dot) and the LIVE toggle should pick up a green accent. That state is driven only by `GET /api/live/status` — never force it in the UI. Amber “Scan QR…” / “Connecting…” means the QR flow is in progress; red means an error. Demo mode never shows HOT.
- [ ] Do not commit, push, or paste `.env`, tokens, logs, or `tangem-map.json` with real data.
- [ ] Refresh (or reload) if prices look stale; the ticker also polls every 60 seconds.

## Common fixes

| Symptom | What to try |
|---|---|
| Port in use | `lsof -nP -iTCP:8787 -sTCP:LISTEN` then stop that PID and start again. |
| Blank page / old UI | Hard-reload the tab. Confirm `public/` was actually copied and the server was restarted. |
| Ticker stuck / “Offline fallback” | Check `/api/prices`. CoinGecko may be rate-limited; Binance is the automatic fallback. Click Refresh. |
| Agent is SAMPLE though a key was added | Restart the server after editing `.env`. Check `hasKey` on `/api/agent/status`. Confirm `AGENT_PROVIDER` if both keys exist. |
| Live connect 400 or no QR | CIMD URL not reachable, or document does not match `client_id`. See Live sign-in above. |
| Connected but empty wallet | `get_tokens` has no amounts. Confirm the adapter is calling `transactions__get_balances`. Read `logs/tools.json` if a tool name has changed. |
| Quote / Review fails with `expiredAt` null | Client skips outputSchema checks and quotes providers with `allSettled`. One bad provider must not fail the whole prepare. |
| Fees card stays at $0 after a swap | History rows need a payin hash. `server/fees.js` fetches the public receipt and caches it. Restart so the new module is loaded, then refresh Activity. |
| “does not support dynamic client registration” | You are on the `remote` (mcp-remote) transport. Use **Direct OAuth (CIMD + PKCE)**. |
| Accidentally almost committed secrets | `.gitignore` already covers `.env`, `logs/`, `.tangem-local/`, `tangem-map.json`, `tangem-live-shots/`, and `backups/`. Still run a privacy grep before any push (no names, addresses, intent ids, tx hashes, keys, emails, tokens). |

## Repo and Pages

Public repo: https://github.com/CryptoCT01/tangem-wallet-command

GitHub Pages is served from `/docs` on `main`. The important URL is `/client-metadata.json`. Changing `docs/index.html` is fine; changing the metadata JSON without a coordinated CIMD update will break Live sign-in.

Commits should be authored as `CryptoCT01 <203338669+CryptoCT01@users.noreply.github.com>` (repo-local git config, not a global identity). Do not push from a machine git user that contains a personal name or email.

## What not to do

- Do not put secrets in source, screenshots, README, or this file.
- Do not execute, broadcast, or “auto-approve” a swap. The product promise is approve-on-card.
- Do not describe Demo data as a live wallet.
- Do not enable a public tunnel that exposes the API — the optional CIMD tunnel, if used, must serve **only** the metadata document.
