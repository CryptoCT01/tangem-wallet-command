# Tangem Wallet Command — status

Written 28 November 2026, after the workshop. This is the checkpoint so work can resume later, including a head start for Tangem's 2027 competition. It names no people, machines, wallet addresses, transaction hashes, intent ids, or keys.

The working copy lives in a local `tangem-dashboard` folder (on the workshop laptop that is `~/Desktop/tangem-dashboard`). The public git remote is `https://github.com/CryptoCT01/tangem-wallet-command`. Do not commit `.env`, `.tangem-local/`, `logs/`, `tangem-live-shots/`, or `backups/`. Do not casually edit `docs/client-metadata.json` or other GitHub Pages files — that document is the live CIMD `client_id` and its bytes must stay stable.

## What works

- **Local dashboard** at `http://127.0.0.1:8787` (Node 18+, no bundler). Demo mode is a labelled sample wallet and runs offline. Live mode talks to `https://mcp.tangem.org/mcp` after the user signs in with the Tangem app (CIMD + PKCE; QR). The server binds to localhost only.
- **Live balances.** `wallets__get_tokens` is a catalogue with no amounts. The adapter follows it with `transactions__get_balances` and converts `rawAmount` with decimals (wei-safe). Unsupported networks fail soft. Tangem Pay `NO_PAY_ACCOUNT` is non-fatal.
- **Rebalance.** Default mix ETH 40 / BTC 40 / USDC 20, minimum trade about $1, Express-supported routes only. Drafts are quotes, not intents.
- **Swaps via Tangem Express.** Prepare-swap builds schema-valid `express__exchange_intent_create` args (asset objects, minor-unit strings, payout from the wallet, `sendNotification`). Nothing is created until the user clicks **Send to Tangem app**. The first real ETH → BTC Express swap from this dashboard completed on **26 November 2026**. Approval and signing happen only in the Tangem app, on the card.
- **Status ticks.** After a request is created, **Check status** uses `express__exchange_intent` and, when a real `txId` is returned, `express__exchange_status`. Sends use `transactions__get_transaction_status`. Completed shows a green tick and **Done** with explorer links; pending shows an amber “Waiting for approval in Tangem app”; failures show a red cross. A gentle 10s poll (up to 5 minutes) starts only after the user clicks Check status.
- **Activity & tax.** Express history is normalised to human amounts and symbols (`0` contract = native). Network reads as e.g. Ethereum → Bitcoin. Route is the provider, with a link when the provider gives one. `FINISHED` is a green pill with a tick. Explorer links use Etherscan for an ETH payin and mempool.space for a BTC payout. Local requests are remembered in the browser and listed under Requests.
- **Fees (28 Nov).** The Fees stat card, the tax Fees column, the history Fees cell and the CSV now fill from history (and local requests). Network gas is `gasUsed * effectiveGasPrice` from a public Ethereum RPC receipt for the payin transaction. The provider take is shown separately as an **estimated spread** (value sent − value received − gas), using prices at the time of the swap when a public kline is available. That spread is not a billed fee. Results are cached under `logs/fee-cache.json` (gitignored).
- **Agent.** DeepSeek via OpenRouter can write a report from the current snapshot. Auto-report only runs while the dashboard page is open. The API key stays in `.env` and must never be printed or committed.

## Known Tangem MCP quirks

- `wallets__get_tokens` has **no balances**. Always pair it with `transactions__get_balances`.
- Quote `outputSchema` marks `expiredAt` as a string and not nullable; some providers return `null`. The official MCP TypeScript SDK then rejects the result. The dashboard calls tools through `client.request` + `CallToolResultSchema` and treats quote failures per provider (`Promise.allSettled`) so one bad quote cannot fail the whole Review. The error wording `MCP error -32603: Tool result does not match outputSchema…` is from the Tangem server; a local SDK mismatch would have been `-32602`.
- There is **no general send/receive history** on the MCP. Activity in live mode is Express swap history (plus requests recorded by this dashboard).
- **Yield deposits cannot be executed via MCP.** The Yield tab can show opportunities; executable actions are hidden or disabled with a reason.
- **Tangem Pay** often returns `NO_PAY_ACCOUNT` for a workshop wallet. Treat it as a quiet skip, not a red banner.
- `express__exchange_status` takes a `txId` from `express__exchange_intent`, never an invented id. Empty `transactions` on an intent means the user has not sent yet, not that the swap failed.
- Amounts in Express tools are minor-unit digit strings. Some providers return dotted minor units; the adapter accepts those. Do not send float `fromAmount` or bare ticker strings into `intent_create`.
- The dashboard never signs and never auto-creates an intent.

## How to run

```bash
cd ~/Desktop/tangem-dashboard   # or a clone of tangem-wallet-command
./start.sh                      # npm install on first run; opens http://127.0.0.1:8787
# or, if the page is already open:
NO_OPEN=1 nohup node server/index.js >> /tmp/tangem-dashboard.log 2>&1 &
```

- `PORT` overrides the default 8787. `./start.sh --mock` rehearses Live against a local mock MCP.
- After a code drop, restart the Node process for `server/` changes; `public/` is served with `no-store`, so a browser refresh is enough for CSS/JS.
- On boot the server tries `reconnectFromStore()` with the cached OAuth tokens in `~/.tangem-dashboard/oauth-tokens.json` (mode 0600). If that session has expired, the user signs in again with the Tangem app. Do not print tokens.
- Leave `.env` and `.tangem-local` untouched unless the user is rotating a key themselves.
- Sanity: `curl -sS http://127.0.0.1:8787/api/live/status` and `curl -sS http://127.0.0.1:8787/api/prices?symbols=ETH,BTC`.

## 2027 competition — head start

The workshop audience asked for a stage demo; a written walkthrough and a reliable live path matter more than improvising at the mic. Suggested next work, in a useful order:

1. **A short demo script** (balances → rebalance draft → Review → Send to the app → status tick → history and fees) so the on-stage path is rehearsed and card-only signing stays obvious.
2. **Tests** for the Express normaliser, intent argument builder, and fee enrichment, so a schema change is visible before a demo.
3. **Richer history** if Tangem ships a transfer-history tool; until then, keep the limitation visible and do not fake sends/receives.
4. **Yield / earn** only if an official MCP tool can actually request a deposit; do not invent contracts.
5. **Fee and quote honesty** — keep spreads labelled as estimates, keep public-RPC gas as the receipt, surface quote expiry clearly.
6. **Resilience** — session resume, schema mismatches like `expiredAt: null`, venue price fallbacks, zero console errors in Live.
7. **Packaging** — one-command start, a clean README, and a Pages CIMD that is never edited casually.

Stay wallet-only: no exchange API keys in this app, no auto-execution, no keys on the server.

## File hints

| Path | Why it matters now |
|---|---|
| `server/adapter.js` | Balances (`get_balances`) and Express history normalisation |
| `server/fees.js` | Public RPC gas + estimated spread, cached in `logs/fee-cache.json` |
| `server/tangem-actions.js` | Prepare-swap / prepare-send / check-intent (no write unless confirmed) |
| `server/mcp-client.js` | CIMD session, `reconnectFromStore`, output-schema workaround |
| `server/index.js` | `/api/live/*`, `/api/fees/lookup` |
| `public/app.js` | UI: review modal, status ticks, activity, fees card, CSV |
| `HANDOVER.md` | Architecture and runbook for the next agent |
| `docs/client-metadata.json` | GitHub Pages CIMD — do not change casually |
