// ─────────────────────────────────────────────────────────────────────────────
// ADAPTER LAYER — the ONLY place that knows about Tangem MCP tool names and
// response shapes. Everything else in the app consumes the normalised
// WalletSnapshot (same shape as server/sample-data.js).
//
// Tangem's tool schemas are only listed after OAuth, so they could not be
// confirmed before the event. This adapter therefore:
//   1. auto-discovers tools by name/description keywords (balances, activity,
//      addresses, Tangem Pay, swap request, transfer request, status),
//   2. lets you pin exact tool names + args in tangem-map.json (no secrets),
//   3. normalises responses tolerantly (structuredContent or JSON text, nested
//      network → token lists, many field-name aliases, raw units + decimals),
//   4. saves every raw response to logs/raw-<tool>.json for quick mapping.
// ─────────────────────────────────────────────────────────────────────────────
import fs from 'node:fs';
import { callTool, tools as listTools } from './mcp-client.js';

const MAP_FILE = 'tangem-map.json';
export function loadMap() { try { return JSON.parse(fs.readFileSync(MAP_FILE, 'utf8')); } catch { return {}; } }
export function saveMap(m) { fs.writeFileSync(MAP_FILE, JSON.stringify(m, null, 2)); return m; }

// keyword rules for discovery (first match by score wins)
const ROLES = {
  balances:  { inc: [/balance/, /portfolio/, /holding/, /asset/, /token/, /wallet/], exc: [/pay/, /swap/, /transfer/, /send/, /history/, /activity/, /transaction/, /status/, /quote/] },
  activity:  { inc: [/activit/, /histor/, /transaction/, /\btxs?\b/, /transfers?_list/], exc: [/pay/, /card/, /status/, /request/, /create/, /send/] },
  addresses: { inc: [/address/, /account/, /receive/], exc: [/pay/, /swap/, /send/, /transfer/] },
  pay:       { inc: [/tangem.?pay/, /\bpay\b/, /card/], exc: [/swap/, /send/] },
  swap:      { inc: [/swap/, /exchange/], exc: [/status/, /quote/, /list/, /histor/] },
  transfer:  { inc: [/transfer/, /send/], exc: [/status/, /list/, /histor/, /pay/] },
  status:    { inc: [/status/, /intent/], exc: [/create/] },
};

export function discover() {
  const tools = listTools();
  const map = loadMap();
  const out = {};
  for (const [role, rule] of Object.entries(ROLES)) {
    if (map[role]?.tool && tools.some((t) => t.name === map[role].tool)) { out[role] = map[role].tool; continue; }
    let best = null, bestScore = 0;
    for (const t of tools) {
      const name = t.name.toLowerCase().replace(/[-.]/g, '_');
      const desc = (t.description || '').toLowerCase();
      let s = 0;
      for (const r of rule.inc) { if (r.test(name)) s += 3; else if (r.test(desc)) s += 1; }
      for (const r of rule.exc) { if (r.test(name)) s -= 4; }
      if (s > bestScore) { bestScore = s; best = t.name; }
    }
    if (best && bestScore >= 3) out[role] = best;
  }
  return out;
}

// ── helpers ──────────────────────────────────────────────────────────────────
export function parseResult(res) {
  if (!res) return null;
  if (res.structuredContent) return res.structuredContent;
  const texts = (res.content || []).filter((c) => c.type === 'text').map((c) => c.text);
  for (const t of texts) {
    try { return JSON.parse(t); } catch {}
    const m = t.match(/[\[{][\s\S]*[\]}]/);
    if (m) { try { return JSON.parse(m[0]); } catch {} }
  }
  return texts.length ? { text: texts.join('\n') } : res;
}

const A = {
  symbol: ['symbol', 'ticker', 'tokenSymbol', 'currencySymbol', 'coinSymbol', 'asset_symbol', 'code'],
  name: ['name', 'tokenName', 'currencyName', 'title'],
  amount: ['amount', 'balance', 'quantity', 'formattedBalance', 'balanceFormatted', 'uiAmount', 'value', 'qty'],
  rawAmount: ['rawBalance', 'raw_amount', 'balanceRaw', 'amountRaw', 'units'],
  decimals: ['decimals', 'decimal', 'precision'],
  chain: ['network', 'networkName', 'chain', 'chainName', 'blockchain', 'blockchainName', 'networkId', 'chainId'],
  contract: ['contractAddress', 'contract', 'tokenAddress', 'mint', 'address_contract'],
  fiat: ['fiatValue', 'fiatBalance', 'valueUsd', 'usdValue', 'balanceUsd', 'fiat', 'quoteUsd', 'value_usd', 'usd'],
  price: ['price', 'priceUsd', 'rate', 'fiatRate', 'usdPrice'],
  hash: ['hash', 'txHash', 'transactionHash', 'txid', 'txId', 'signature'],
  time: ['timestamp', 'time', 'date', 'createdAt', 'blockTime', 'confirmedAt', 'datetime'],
  type: ['type', 'direction', 'kind', 'category', 'operation', 'action'],
  from: ['from', 'sender', 'source', 'fromAddress'],
  to: ['to', 'recipient', 'destination', 'toAddress'],
  status: ['status', 'state'],
  fee: ['fee', 'networkFee', 'gasFee'],
  address: ['address', 'walletAddress', 'publicAddress', 'account'],
};
const NEST = ['token', 'asset', 'currency', 'coin', 'tokenInfo', 'metadata'];

function pick(o, keys) {
  if (!o || typeof o !== 'object') return undefined;
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && typeof o[k] !== 'object') return o[k];
  for (const n of NEST) if (o[n] && typeof o[n] === 'object') for (const k of keys) if (o[n][k] !== undefined && typeof o[n][k] !== 'object') return o[n][k];
  // value objects like { amount: { value: "1.2", currency: "ETH" } }
  for (const k of keys) if (o[k] && typeof o[k] === 'object' && (o[k].value !== undefined || o[k].amount !== undefined)) return o[k].value ?? o[k].amount;
  return undefined;
}
const num = (v) => { if (v === undefined || v === null || v === '') return undefined; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,\s$]/g, '')); return Number.isFinite(n) ? n : undefined; };
const titleChain = (c) => { if (c === undefined) return 'Unknown'; const s = String(c); const m = { eth: 'Ethereum', ethereum: 'Ethereum', btc: 'Bitcoin', bitcoin: 'Bitcoin', sol: 'Solana', solana: 'Solana', tron: 'Tron', trx: 'Tron', polygon: 'Polygon', matic: 'Polygon', arbitrum: 'Arbitrum', 'arbitrum-one': 'Arbitrum', bsc: 'BNB Chain', binance: 'BNB Chain', 'binance-smart-chain': 'BNB Chain', base: 'Base', optimism: 'Optimism', ton: 'TON', avalanche: 'Avalanche', '1': 'Ethereum', '137': 'Polygon', '42161': 'Arbitrum', '56': 'BNB Chain', '8453': 'Base', '10': 'Optimism' }; return m[s.toLowerCase()] || s.charAt(0).toUpperCase() + s.slice(1); };
function toIso(v) {
  if (v === undefined) return undefined;
  if (typeof v === 'number' || /^\d+$/.test(String(v))) { const n = Number(v); return new Date(n < 1e12 ? n * 1000 : n).toISOString(); }
  const d = new Date(v); return isNaN(d) ? undefined : d.toISOString();
}

function walk(node, visit, ctx = {}, depth = 0) {
  if (depth > 8 || node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit, ctx, depth + 1)); return; }
  const c = { ...ctx };
  const ch = pick(node, A.chain); if (ch !== undefined && typeof ch !== 'object') c.chain = ch;
  const ad = node.address && typeof node.address === 'string' ? node.address : undefined; if (ad) c.address = ad;
  visit(node, c);
  for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object' && !NEST.includes(k)) walk(v, visit, c, depth + 1);
}

export function normaliseAssets(data) {
  const out = [];
  walk(data, (o, ctx) => {
    const symbol = pick(o, A.symbol);
    let amount = num(pick(o, A.amount));
    const raw = num(pick(o, A.rawAmount)); const dec = num(pick(o, A.decimals));
    if (amount === undefined && raw !== undefined && dec !== undefined) amount = raw / 10 ** dec;
    if (!symbol || amount === undefined || typeof symbol !== 'string' || symbol.length > 24) return;
    const fiat = num(pick(o, A.fiat)); const price = num(pick(o, A.price));
    out.push({
      id: `live-${out.length}`, symbol: symbol.toUpperCase(), name: String(pick(o, A.name) ?? symbol),
      chain: titleChain(pick(o, A.chain) ?? ctx.chain), amount, contract: pick(o, A.contract),
      isNative: !pick(o, A.contract), verified: o.verified ?? o.isVerified ?? o.trusted ?? null,
      priceUsd: price ?? (fiat !== undefined && amount ? fiat / amount : undefined), valueUsd: fiat,
      raw: o,
    });
  });
  return out;
}

function txType(o, amount) {
  const t = String(pick(o, A.type) ?? '').toLowerCase();
  if (/swap|exchange|trade/.test(t)) return 'swap';
  if (/in(coming)?$|receiv|deposit|credit|airdrop/.test(t)) return 'receive';
  if (/out(going)?$|send|sent|withdraw|debit|transfer/.test(t)) return 'send';
  if (/approv/.test(t)) return 'approve';
  if (o.isIncoming === true || o.incoming === true) return 'receive';
  if (o.isIncoming === false || o.incoming === false || o.isOutgoing === true) return 'send';
  if (amount !== undefined && amount < 0) return 'send';
  return 'other';
}

export function normaliseActivity(data) {
  const out = [];
  walk(data, (o, ctx) => {
    const hash = pick(o, A.hash); const time = toIso(pick(o, A.time));
    if (!hash && !time) return;
    const amountRaw = num(pick(o, A.amount));
    if (amountRaw === undefined && !pick(o, A.type)) return;
    const type = txType(o, amountRaw);
    out.push({
      id: String(hash ?? `live-tx-${out.length}`), hash: hash ? String(hash) : undefined, time,
      type, chain: titleChain(pick(o, A.chain) ?? ctx.chain), asset: String(pick(o, A.symbol) ?? '?').toUpperCase(),
      amount: amountRaw !== undefined ? Math.abs(amountRaw) : undefined,
      toAsset: o.toSymbol ?? o.toToken?.symbol ?? o.destinationSymbol, toAmount: num(o.toAmount ?? o.destinationAmount),
      valueUsd: num(pick(o, A.fiat)), counterparty: type === 'receive' ? pick(o, A.from) : pick(o, A.to),
      fee: num(pick(o, A.fee)), status: pick(o, A.status) ?? 'confirmed', raw: o,
    });
  });
  // de-dupe nested duplicates
  const seen = new Set();
  return out.filter((t) => (seen.has(t.id) ? false : seen.add(t.id))).sort((a, b) => String(b.time).localeCompare(String(a.time)));
}

export function normaliseAddresses(data) {
  const out = [];
  walk(data, (o, ctx) => { const a = pick(o, A.address) ?? ctx.address; const ch = pick(o, A.chain) ?? ctx.chain; if (typeof a === 'string' && a.length > 20 && ch !== undefined) out.push({ chain: titleChain(ch), address: a }); });
  const seen = new Set();
  return out.filter((x) => (seen.has(x.chain + x.address) ? false : seen.add(x.chain + x.address)));
}

// fill required args with sensible defaults (limit etc.)
function defaultArgs(toolName, override = {}) {
  const t = listTools().find((x) => x.name === toolName);
  const args = { ...override };
  const props = t?.inputSchema?.properties || {};
  for (const req of t?.inputSchema?.required || []) {
    if (args[req] !== undefined) continue;
    if (/limit|count|size/i.test(req)) args[req] = 100;
    else if (/currency|fiat/i.test(req)) args[req] = 'usd';
    else if (props[req]?.default !== undefined) args[req] = props[req].default;
  }
  return args;
}

export async function fetchSnapshot() {
  const roles = discover();
  const map = loadMap();
  const errors = [];
  const raw = {};
  async function run(role) {
    if (!roles[role]) return undefined;
    try {
      const res = await callTool(roles[role], defaultArgs(roles[role], map[role]?.args));
      if (res.isError) throw new Error(JSON.stringify(res.content).slice(0, 300));
      raw[role] = parseResult(res);
      return raw[role];
    } catch (e) { errors.push(`${role} (${roles[role]}): ${e.message}`); return undefined; }
  }
  const [bal, act, addr, pay] = await Promise.all([run('balances'), run('activity'), run('addresses'), run('pay')]);
  const assets = bal ? normaliseAssets(bal) : [];
  return {
    source: 'live', sample: false,
    wallet: { name: raw.balances?.walletName ?? raw.balances?.wallet?.name ?? 'Tangem Wallet (live)', id: raw.balances?.walletId ?? 'live' },
    fetchedAt: new Date().toISOString(),
    assets, activity: act ? normaliseActivity(act) : [], addresses: addr ? normaliseAddresses(addr) : normaliseAddresses(bal || {}),
    pay: pay ? { balanceUsd: num(pick(pay, ['balance', 'available', 'amount', 'balanceUsd'])), transactions: normaliseActivity(pay).slice(0, 10) } : null,
    roles, errors, notes: errors.length ? ['Some MCP calls failed — see MCP console'] : [],
  };
}

// Normalise a pasted / imported JSON blob (fallback if live connect fails)
export function snapshotFromImport(obj) {
  const data = obj.balances || obj.assets || obj.portfolio ? obj : { balances: obj };
  return {
    source: 'import', sample: false, wallet: { name: 'Imported Tangem data', id: 'import' }, fetchedAt: new Date().toISOString(),
    assets: normaliseAssets(data.balances ?? data.assets ?? data.portfolio ?? data),
    activity: normaliseActivity(data.activity ?? data.history ?? data.transactions ?? {}),
    addresses: normaliseAddresses(data.addresses ?? data),
    pay: null, notes: ['Imported from JSON'],
  };
}

// ── transaction REQUESTS (never executed here — approved in the Tangem app) ──
const SWAP_ALIASES = {
  from: ['fromToken', 'fromSymbol', 'fromAsset', 'sourceToken', 'sellToken', 'from', 'tokenIn', 'inputToken', 'fromCurrency'],
  to: ['toToken', 'toSymbol', 'toAsset', 'destinationToken', 'buyToken', 'to', 'tokenOut', 'outputToken', 'toCurrency'],
  amount: ['amount', 'fromAmount', 'sellAmount', 'amountIn', 'inputAmount', 'value'],
  fromChain: ['fromNetwork', 'fromChain', 'network', 'chain', 'sourceNetwork', 'blockchain'],
  toChain: ['toNetwork', 'toChain', 'destinationNetwork'],
};
const TRANSFER_ALIASES = {
  token: ['token', 'symbol', 'asset', 'currency', 'tokenSymbol'],
  amount: ['amount', 'value'],
  to: ['to', 'recipient', 'destination', 'address', 'toAddress', 'destinationAddress'],
  chain: ['network', 'chain', 'blockchain'],
  memo: ['memo', 'tag', 'destinationTag', 'comment'],
};
function fill(schema, aliases, values) {
  const props = Object.keys(schema?.properties || {});
  const args = {};
  for (const [k, list] of Object.entries(aliases)) {
    if (values[k] === undefined) continue;
    const hit = list.find((a) => props.includes(a)) || props.find((p) => list.some((a) => p.toLowerCase() === a.toLowerCase()));
    if (hit) args[hit] = values[k];
    else if (!props.length) args[k] = values[k];
  }
  return args;
}
export function draftRequest(kind, values) {
  const roles = discover();
  const toolName = roles[kind];
  const tool = listTools().find((t) => t.name === toolName);
  const args = tool ? fill(tool.inputSchema, kind === 'swap' ? SWAP_ALIASES : TRANSFER_ALIASES, values) : values;
  return { tool: toolName || null, args, schema: tool?.inputSchema || null, missing: (tool?.inputSchema?.required || []).filter((r) => args[r] === undefined) };
}
