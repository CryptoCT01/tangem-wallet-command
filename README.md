<div align="center">

<img src="docs/screenshots/00-splash.png" alt="Tangem Wallet Command" width="100%">

# Tangem Wallet Command

**An all-in-one Tangem wallet command centre built on the Tangem MCP.**
Health · Activity & tax · Rebalance · Guardian · Yield · AI agent

Built for the **Tangem Build MCP Workshop, Nov 2026**. For the 28 November checkpoint and a head start on the 2027 competition, see [STATUS.md](STATUS.md).

[![Node](https://img.shields.io/badge/node-%E2%89%A518.17-3dff9c?logo=node.js&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-e8b84a.svg)](LICENSE)
[![Tangem MCP](https://img.shields.io/badge/Tangem-MCP-3ee8f0)](https://tangem.com/)
[![MCP SDK](https://img.shields.io/badge/MCP-TypeScript%20SDK-b794ff)](https://github.com/modelcontextprotocol/typescript-sdk)
[![DeepSeek](https://img.shields.io/badge/AI-DeepSeek-4d6bfe)](https://platform.deepseek.com/)

</div>

---

Your Tangem card keeps your keys offline. This project gives the **wallet itself** a cockpit. It reads balances and activity through the Tangem MCP and turns them into one dashboard: portfolio health, a tax-ready history, a rebalance planner, plain-English security alerts, yield ideas and an AI analyst.

**It never moves funds on its own.** The Tangem MCP can only *request* transfers and swaps. Every request opens in the Tangem app, and you approve it by tapping your card.

> **Demo mode uses SAMPLE data.** A fictional wallet ships with the app so every tab works offline. It is labelled "SAMPLE DATA" throughout the UI and is not a real wallet. Switch to **LIVE** to read your own wallet through the Tangem MCP.

## Features

| Tab | What it does |
|---|---|
| **01 Wallet health** | Total value, 24h / 7d change, allocation by token (donut) and network, a 0–100 health score with breakdown, flags for **dust, unknown and scam-looking tokens**, and the Tangem Pay balance (read-only). |
| **02 Activity & tax** | Send / receive / swap history with fiat values. Filter by type, period, network, asset or search. Per-asset tax summary and **CSV export** (Koinly / CoinTracker friendly). |
| **03 Rebalance** | Target weights (presets or sliders) plus a drift band. Shows drift bars and **draft swaps**, each marked *"Draft: approve on your Tangem card"*. In LIVE mode a draft becomes a swap **request** in the Tangem app. Nothing is executed automatically. |
| **04 Guardian** | Tunable rules: large outflows, new token airdrops (drainer bait), scam-looking tokens, first-time recipients (address poisoning), unusual activity, concentration and dust. Each alert is explained in plain English with a next step. |
| **05 Yield finder** | Idle stablecoins and stakeable assets, the best option for each, and estimated yearly earnings. Demo uses clearly labelled **EXAMPLE** rates. LIVE uses real pools from DeFiLlama. |
| **06 AI agent** | A DeepSeek analyst. Use **Scan now** for a one-off report, or **Auto-report** (15m / 1h / 4h / daily) for scheduled ones. Each report covers health, risks, yield ideas and rebalance drafts that hand off to the approve-on-card flow. Includes report history and optional browser notifications. |
| **⚙ MCP console** | Connection status, every Tangem tool and its schema, a runner for read-only tools, and a role mapping (which tool feeds which tab). |

Also included: a **DEMO / LIVE** toggle, a live price ticker (CoinGecko, with a Binance public-ticker fallback, refreshed every 60 seconds), info “i” buttons on every section, a splash screen, and a local mock MCP and mock LLM for rehearsals.

## Screenshots

| | |
|---|---|
| ![Wallet health](docs/screenshots/01-health.png) | ![Activity & tax](docs/screenshots/02-activity.png) |
| **Wallet health:** value, allocation, health score, token flags | **Activity & tax:** filters, fiat values, CSV export |
| ![Rebalance](docs/screenshots/03-rebalance.png) | ![Guardian](docs/screenshots/04-guardian.png) |
| **Rebalance:** targets, drift, draft swaps | **Guardian:** rules and plain-English alerts |
| ![Yield finder](docs/screenshots/05-yield.png) | ![AI agent](docs/screenshots/06-agent.png) |
| **Yield finder:** idle capital and options (example rates) | **AI agent:** health breakdown, risks, drafts (sample report) |
| ![Swap request](docs/screenshots/07-swap-request.png) | ![MCP console](docs/screenshots/08-console.png) |
| **Swap request:** you approve on your card | **MCP console:** tools, schemas, mapping |

*All screenshots show the built-in sample wallet.*

## Quick start

Requires **Node.js 18.17+** (`brew install node` on macOS).

```bash
git clone https://github.com/CryptoCT01/tangem-wallet-command.git
cd tangem-wallet-command
./start.sh          # installs dependencies on first run, then serves http://localhost:8787
```

- **DEMO** works offline straight away, using the sample wallet.
- The server binds to **127.0.0.1 only**, so wallet data never leaves your machine.
- Options: `PORT=9000`, `NO_OPEN=1` (don't auto-open the browser).
- Rehearse LIVE without a wallet: `./start.sh --mock` (local mock Tangem MCP, flagged "MOCK MCP" in the UI).

## Live sign-in (Tangem MCP)

The Tangem MCP lives at `https://mcp.tangem.org/mcp` and uses OAuth 2.1. You sign in by scanning a **QR code with the Tangem app**, picking one wallet and tapping Connect.

**How Tangem identifies clients.** Tangem's authorization server (`authentication.tangem.org`) has **no dynamic client registration**. It supports [OAuth Client ID Metadata Documents](https://modelcontextprotocol.io/specification/draft/basic/authorization) (**CIMD**) with PKCE S256 for public clients. With CIMD, the app's `client_id` is an HTTPS URL that serves a small public JSON file describing the app. No secret is involved.

This project's metadata document is [`cimd/client-metadata.json`](cimd/client-metadata.json). A copy in [`docs/client-metadata.json`](docs/client-metadata.json) can be served by GitHub Pages at
`https://cryptoct01.github.io/tangem-wallet-command/client-metadata.json`.

```bash
TANGEM_CLIENT_METADATA_URL=https://cryptoct01.github.io/tangem-wallet-command/client-metadata.json ./start.sh
# then click LIVE → Connect: the Tangem QR page opens in your browser
```

When you click Connect, the server:
1. discovers Tangem's metadata;
2. opens the authorisation page with PKCE and a `127.0.0.1` callback;
3. exchanges the code for tokens (public client, no secret);
4. connects over Streamable HTTP with a bearer token.

Tokens are stored in `~/.tangem-dashboard/` (permissions 0600), never in the repo.

Self-hosting the document: `npm run cimd -- https://<your-host>/path/client-metadata.json [port]` rewrites it so `client_id` matches your URL exactly. Other options: `TANGEM_CLIENT_ID` (a pre-registered client), `TANGEM_SCOPE`, and `TANGEM_CIMD_TUNNEL=1` (opt-in temporary cloudflared tunnel).

> **Current status:** the GitHub Pages metadata document above is **accepted** by Tangem's authorization server. An authorize request with this `client_id` redirects to Tangem's *"Connect Tangem to MCP Server"* QR page. Unhosted or unknown client IDs get **HTTP 400**. The full QR → card → token → tool-call loop has not yet been verified end to end against a real wallet. Treat live mode as **beta**.
>
> Fallback while testing: use **DEMO** mode, or **Import JSON**. Connect Tangem in an AI client that already has access, ask for your balances and activity as raw JSON, and paste the result into *MCP console → Import JSON*.

## AI agent setup (DeepSeek)

Keys are read **only** from your environment or a local `.env` file. `.env` is gitignored, and keys are never in the code or the UI.

```bash
cp .env.example .env
# edit .env and set ONE of:
#   DEEPSEEK_API_KEY=<your-deepseek-key>        → api.deepseek.com  (deepseek-chat / deepseek-reasoner)
#   OPENROUTER_API_KEY=<your-openrouter-key>    → openrouter.ai     (deepseek/deepseek-chat / deepseek/deepseek-r1)
./start.sh
```

- If both are set, DeepSeek direct wins unless `AGENT_PROVIDER=openrouter`.
- **No key?** The Agent tab produces a clearly labelled **SAMPLE report**, built locally from the dashboard data.
- **Auto-report** runs in the local server while the dashboard is open. The page sends a fresh snapshot every 60 seconds, and scheduled runs are skipped if the dashboard has been closed for a few minutes.
- **What is sent:** balances, allocation, flags, the last 30 transactions (with shortened addresses), drift, alerts and yield options. Any field that looks like a secret is stripped before sending.
- **Answer checks:** the model's JSON is validated. Drafts from scam or unknown tokens, drafts under $25, and drafts over 50% of the wallet are dropped.
- **Testing without a key:** `npm run mock-llm`, then `DEEPSEEK_API_KEY=mock DEEPSEEK_BASE_URL=http://127.0.0.1:9911 ./start.sh`.

## Security model

- **Read-only by default.** The dashboard reads balances and activity. The MCP console blocks request-type tools unless they go through the explicit request flow.
- **Every transfer or swap is approved on the card.** The Tangem MCP can only create *requests*. They open in the Tangem app, where you check the amount, fee and provider, then tap your card. Rebalance and AI suggestions are always **drafts**.
- **No keys stored.** No private keys or seed phrases ever exist in this app. OAuth tokens live in your home directory with 0600 permissions, and AI keys stay in `.env`.
- **Local only.** The server listens on 127.0.0.1. The optional CIMD tunnel serves only the public metadata document.
- **One wallet per connection**, and you can revoke access any time in the Tangem app (*Settings → Connections*).

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser · public/"]
    UI["Dashboard UI<br/>(vanilla JS)<br/>Health · Activity · Rebalance<br/>Guardian · Yield · Agent · Console"]
  end
  subgraph Server["Local Node server · 127.0.0.1"]
    API["server/index.js<br/>JSON API"]
    AD["adapter.js<br/>tool discovery + normalisation"]
    MC["mcp-client.js<br/>MCP TypeScript SDK"]
    OA["tangem-oauth.js<br/>CIMD · PKCE · refresh"]
    AG["agent.js<br/>scan + auto-report"]
    MK["market.js<br/>prices · yields"]
  end
  UI <--> API
  API --> AD --> MC
  MC -- "Streamable HTTP + Bearer" --> TMCP["Tangem MCP<br/>mcp.tangem.org"]
  OA -- "OAuth 2.1 (QR in Tangem app)" --> TAUTH["authentication.tangem.org"]
  MC -.-> OA
  API --> AG -- "JSON report" --> LLM["DeepSeek / OpenRouter"]
  API --> MK --> EXT["CoinGecko · DeFiLlama"]
  TMCP -. "swap / transfer request" .-> APP["Tangem app<br/>approve with card"]
```

```
public/                 index.html · styles.css · app.js (no build step)
server/index.js         HTTP server + JSON API
server/adapter.js       Tangem tool discovery & response normalisation → WalletSnapshot
server/mcp-client.js    MCP client: direct Streamable HTTP (default) or mcp-remote
server/tangem-oauth.js  OAuth for Tangem: CIMD client_id, PKCE S256, 127.0.0.1 callback, refresh
server/agent.js         DeepSeek / OpenRouter agent, JSON validation, auto-report scheduler
server/market.js        CoinGecko prices · DeFiLlama yields (cached, with fallbacks)
server/sample-data.js   fictional demo wallet (SAMPLE)
server/mock-*.js        mock Tangem MCP and mock LLM for rehearsals
cimd/                   Client ID Metadata Document
docs/                   screenshots · GitHub Pages copy of the metadata document
HANDOVER.md              short brief for another agent continuing the project
```

Everything Tangem-specific sits in `server/adapter.js`. Exact tool names can be pinned in `tangem-map.json` (gitignored) from the MCP console.

## Roadmap

- [x] CIMD client ID hosted on GitHub Pages and accepted by Tangem
- [ ] Verified live sign-in end to end with a real wallet
- [ ] Map confirmed Tangem MCP tool schemas (balances, activity, swap/transfer request, status)
- [ ] Request status tracking after approving on the card
- [ ] Historical fiat prices for tax export (instead of current-price estimates)
- [ ] Multi-wallet view (one connection per wallet)
- [ ] Tangem Pay spending insights
- [ ] Agent: weekly digest and custom rules in natural language
- [ ] Packaged desktop build

## Disclaimer

Community project, not affiliated with or endorsed by Tangem. Not financial or tax advice. Always verify every request in the Tangem app before you approve it.

## Changelog

**26 Nov 2026 (afternoon).** Activity summary boxes (Received / Sent / Swapped / Fees) now match the header stats: accent rail, tint, icon and colour-coded values. All page cards have stronger borders and tinted headers. Connect MCP, Refresh and MCP console are styled icon buttons. A real Live session turns Connect MCP into a glowing green **Wallet connected · HOT** pill (plus a green accent on the LIVE toggle), driven only by `/api/live/status`.

**26 Nov 2026.** Visual pass for the workshop: stronger colour-coded header stats (with 7-day CoinGecko sparklines), status and footer pills, brighter contrast, and tab buttons with number badges and a clear active state. Ticker prices refresh every 60 seconds; CoinGecko is backed by Binance’s public 24h ticker. Info “i” buttons and clickable agent report history from the previous pass stay in place. See `HANDOVER.md` if you are picking the project up cold.

## License

[MIT](LICENSE) © 2026 CryptoCT01
