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
import { enrichActivityFees } from './fees.js';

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
  rawAmount: ['rawAmount', 'rawBalance', 'raw_amount', 'balanceRaw', 'amountRaw', 'units'],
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
// Convert a minor-unit integer string without first coercing it to Number (ETH wei exceeds 2^53).
function fromRaw(raw, dec) {
  if (raw == null || dec == null) return undefined;
  const s = String(raw).trim();
  const neg = s.startsWith('-');
  const body = s.replace(/^-/, '');
  const d = Number(dec);
  if (!Number.isFinite(d) || d < 0) return undefined;
  // Some Express providers return a dotted minor-unit string (e.g. "26376.072" sats).
  if (/^\d+\.\d+$/.test(body)) {
    const n = Number(body) / 10 ** d;
    return Number.isFinite(n) ? (neg ? -n : n) : undefined;
  }
  if (!/^\d+$/.test(body)) return undefined;
  const pad = (body.replace(/^0+/, '') || '0').padStart(d + 1, '0');
  return (neg ? -1 : 1) * Number(d ? `${pad.slice(0, pad.length - d)}.${pad.slice(pad.length - d)}` : pad);
}
const titleChain = (c) => { if (c === undefined) return 'Unknown'; const s = String(c); const m = { eth: 'Ethereum', ethereum: 'Ethereum', btc: 'Bitcoin', bitcoin: 'Bitcoin', sol: 'Solana', solana: 'Solana', tron: 'Tron', trx: 'Tron', polygon: 'Polygon', matic: 'Polygon', arbitrum: 'Arbitrum', 'arbitrum-one': 'Arbitrum', bsc: 'BNB Chain', binance: 'BNB Chain', 'binance-smart-chain': 'BNB Chain', base: 'Base', optimism: 'Optimism', ton: 'TON', avalanche: 'Avalanche', '1': 'Ethereum', '137': 'Polygon', '42161': 'Arbitrum', '56': 'BNB Chain', '8453': 'Base', '10': 'Optimism' }; return m[s.toLowerCase()] || s.charAt(0).toUpperCase() + s.slice(1); };


const NATIVE_BY_NET = {
  ethereum: { symbol: 'ETH', decimals: 18 }, eth: { symbol: 'ETH', decimals: 18 },
  bitcoin: { symbol: 'BTC', decimals: 8 }, btc: { symbol: 'BTC', decimals: 8 },
  solana: { symbol: 'SOL', decimals: 9 }, sol: { symbol: 'SOL', decimals: 9 },
  polygon: { symbol: 'POL', decimals: 18 }, matic: { symbol: 'POL', decimals: 18 },
  'arbitrum-one': { symbol: 'ETH', decimals: 18 }, arbitrum: { symbol: 'ETH', decimals: 18 },
  base: { symbol: 'ETH', decimals: 18 }, optimism: { symbol: 'ETH', decimals: 18 },
  bsc: { symbol: 'BNB', decimals: 18 }, 'bnb chain': { symbol: 'BNB', decimals: 18 },
  avalanche: { symbol: 'AVAX', decimals: 18 },
};

const EXPLORER_TX = {
  ethereum: (h) => `https://etherscan.io/tx/${encodeURIComponent(h)}`,
  eth: (h) => `https://etherscan.io/tx/${encodeURIComponent(h)}`,
  bitcoin: (h) => `https://mempool.space/tx/${encodeURIComponent(h)}`,
  btc: (h) => `https://mempool.space/tx/${encodeURIComponent(h)}`,
  solana: (h) => `https://solscan.io/tx/${encodeURIComponent(h)}`,
  sol: (h) => `https://solscan.io/tx/${encodeURIComponent(h)}`,
  polygon: (h) => `https://polygonscan.com/tx/${encodeURIComponent(h)}`,
  'arbitrum-one': (h) => `https://arbiscan.io/tx/${encodeURIComponent(h)}`,
  arbitrum: (h) => `https://arbiscan.io/tx/${encodeURIComponent(h)}`,
  base: (h) => `https://basescan.org/tx/${encodeURIComponent(h)}`,
  optimism: (h) => `https://optimistic.etherscan.io/tx/${encodeURIComponent(h)}`,
  bsc: (h) => `https://bscscan.com/tx/${encodeURIComponent(h)}`,
  avalanche: (h) => `https://snowtrace.io/tx/${encodeURIComponent(h)}`,
};

const EXPLORER_LABEL = {
  ethereum: 'Etherscan', eth: 'Etherscan',
  bitcoin: 'mempool.space', btc: 'mempool.space',
  solana: 'Solscan', sol: 'Solscan',
  polygon: 'Polygonscan',
  'arbitrum-one': 'Arbiscan', arbitrum: 'Arbiscan',
  base: 'Basescan', optimism: 'Optimism Etherscan',
  bsc: 'BscScan', avalanche: 'Snowtrace',
};

function normContract(c) {
  if (c == null || c === '' || c === '0' || /^0x0+$/i.test(String(c))) return '0';
  return String(c).toLowerCase();
}

function explorerFor(network, hash) {
  if (!hash) return null;
  const key = String(network || '').trim().toLowerCase().replace(/\s+/g, '-');
  const fn = EXPLORER_TX[key];
  return fn ? fn(String(hash)) : null;
}

function explorerLabel(network) {
  const key = String(network || '').trim().toLowerCase().replace(/\s+/g, '-');
  return EXPLORER_LABEL[key] || 'block explorer';
}

function buildAssetIndex(catalogue = {}) {
  const index = new Map();
  const add = (network, contract, symbol, decimals) => {
    if (!network || !symbol) return;
    const net = String(network).toLowerCase();
    const rec = { symbol: String(symbol).toUpperCase(), decimals: decimals == null ? undefined : Number(decimals), network: net };
    const c = normContract(contract);
    if (!index.has(`${net}:${c}`)) index.set(`${net}:${c}`, rec);
  };
  const take = (list) => {
    if (!Array.isArray(list)) return;
    for (const t of list) {
      add(t.networkId || t.network || t.chain, t.contractAddress ?? t.contract ?? t.tokenAddress, t.symbol, t.decimals);
    }
  };
  take(catalogue.tokens);
  take(catalogue.expressAssets);
  take(catalogue.assets);
  for (const [net, rec] of Object.entries(NATIVE_BY_NET)) {
    add(net, '0', rec.symbol, rec.decimals);
  }
  return index;
}

function resolveAsset(index, network, contract, decimals) {
  const net = String(network || '').toLowerCase();
  const c = normContract(contract);
  const hit = (index && (index.get(`${net}:${c}`) || (c === '0' ? index.get(`${net}:0`) : null))) || null;
  const fallback = NATIVE_BY_NET[net];
  return {
    symbol: hit?.symbol || (c === '0' && fallback ? fallback.symbol : '?'),
    decimals: decimals != null && decimals !== '' ? Number(decimals) : (hit?.decimals ?? fallback?.decimals),
    network: net,
  };
}

function isExpressExchange(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  const fromNet = o.fromNetwork || o.from?.network;
  const toNet = o.toNetwork || o.to?.network;
  if (!fromNet || !toNet) return false;
  const hasAmt = o.fromAmount != null || o.toAmount != null || o.toActualAmount != null;
  if (!hasAmt) return false;
  return !!(o.status || o.payinHash || o.payoutHash || o.txId || String(o.type || '').toLowerCase() === 'exchange');
}

function normaliseExpressRow(o, index) {
  const fromNet = o.fromNetwork || o.from?.network;
  const toNet = o.toNetwork || o.to?.network;
  const from = resolveAsset(index, fromNet, o.fromContractAddress ?? o.from?.contractAddress, o.fromDecimals ?? o.from?.decimals);
  const to = resolveAsset(index, toNet, o.toContractAddress ?? o.to?.contractAddress, o.toDecimals ?? o.to?.decimals);
  const fromAmt = fromRaw(o.fromAmount, from.decimals);
  const toAmt = fromRaw(o.toActualAmount ?? o.toAmount, to.decimals);
  const payinHash = o.payinHash || null;
  const payoutHash = o.payoutHash || null;
  const hash = payoutHash || payinHash || null;
  const payinExplorerUrl = explorerFor(fromNet, payinHash);
  const payoutExplorerUrl = explorerFor(toNet, payoutHash);
  const status = String(o.status || 'unknown');
  return {
    id: String(hash || o.txId || o.externalTxId || `express-${o.updatedAt || o.createdAt || ''}`),
    hash: hash || undefined,
    payinHash,
    payoutHash,
    payinExplorerUrl,
    payoutExplorerUrl,
    explorerUrl: payoutExplorerUrl || payinExplorerUrl || o.externalTxUrl || undefined,
    externalTxUrl: o.externalTxUrl || undefined,
    time: toIso(o.updatedAt || o.createdAt),
    type: 'swap',
    chain: `${titleChain(fromNet)} → ${titleChain(toNet)}`,
    fromChain: titleChain(fromNet),
    toChain: titleChain(toNet),
    asset: from.symbol,
    amount: fromAmt !== undefined ? Math.abs(fromAmt) : undefined,
    toAsset: to.symbol,
    toAmount: toAmt !== undefined ? Math.abs(toAmt) : undefined,
    valueUsd: num(o.valueUsd),
    provider: o.provider || undefined,
    counterparty: o.provider || undefined,
    fee: num(o.fee),
    status,
  };
}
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
    const raw = pick(o, A.rawAmount); const dec = pick(o, A.decimals);
    if (amount === undefined) amount = fromRaw(raw, dec);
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

export function normaliseActivity(data, catalogue = {}) {
  const index = buildAssetIndex(catalogue);
  const out = [];
  walk(data, (o, ctx) => {
    if (isExpressExchange(o)) {
      const row = normaliseExpressRow(o, index);
      if (row) out.push(row);
      return;
    }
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
  walk(data, (o, ctx) => {
    const ch = pick(o, A.chain) ?? ctx.chain;
    const many = Array.isArray(o.addresses) ? o.addresses : [];
    const one = pick(o, A.address) ?? ctx.address;
    const list = many.length ? many : (one ? [one] : []);
    for (const item of list) {
      const a = typeof item === 'string' ? item : pick(item, A.address);
      if (typeof a === 'string' && a.length > 20 && ch !== undefined) out.push({ chain: titleChain(ch), address: a });
    }
  });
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

function tokenAddrs(t) {
  const raw = t.addresses ?? t.address ?? t.walletAddress;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((a) => (typeof a === 'string' ? a : a?.address || a?.walletAddress)).filter((a) => typeof a === 'string' && a.length > 8);
}

// wallets__get_tokens is a catalogue (symbol, network, decimals, addresses) with no amounts.
// transactions__get_balances is the read tool that returns rawAmount per network + address.
async function attachOnChainBalances(data, errors) {
  const tokens = data?.tokens;
  if (!Array.isArray(tokens) || !listTools().some((t) => t.name === 'transactions__get_balances')) return data;
  const missing = tokens.filter((t) => pick(t, A.amount) === undefined && pick(t, A.rawAmount) === undefined);
  if (!missing.length) return data;
  await Promise.all(missing.map(async (t) => {
    const addrs = tokenAddrs(t);
    if (!t.networkId || !addrs.length) return;
    const contract = t.contractAddress || t.contract || null;
    let total = 0n, dec = t.decimals, ok = false;
    for (const walletAddress of addrs) {
      try {
        const res = await callTool('transactions__get_balances', {
          request: { networkId: t.networkId, walletAddress, tokens: contract ? [{ contractAddress: contract, decimals: t.decimals }] : [] },
        });
        if (res.isError) throw new Error(JSON.stringify(res.content).slice(0, 200));
        const parsed = parseResult(res);
        if (parsed?.status !== 'OK' || !Array.isArray(parsed.balances)) {
          // Some networks (often UTXO) are listed by get_tokens but not readable here.
          if (parsed?.status && parsed.status !== 'OK') continue;
          errors.push(`balances (transactions__get_balances ${t.networkId}): ${parsed?.status || 'no balances'}`);
          continue;
        }
        const entry = contract
          ? parsed.balances.find((b) => String(b.contractAddress || '').toLowerCase() === String(contract).toLowerCase())
          : parsed.balances[0];
        if (entry?.rawAmount != null) {
          total += BigInt(String(entry.rawAmount));
          if (entry.decimals != null) dec = entry.decimals;
          ok = true;
        }
      } catch (e) {
        const msg = String(e.message || '');
        if (/supported|UNAVAILABLE|not supported|RATE_LIMITED/i.test(msg)) continue;
        errors.push(`balances (transactions__get_balances ${t.networkId}): ${msg}`);
      }
    }
    if (ok) {
      t.rawAmount = total.toString();
      t.decimals = dec;
      t.amount = fromRaw(t.rawAmount, dec);
    }
  }));
  return data;
}

async function loadExpressAssets() {
  if (!listTools().some((t) => t.name === 'express__assets')) return [];
  try {
    const res = await callTool('express__assets', defaultArgs('express__assets'));
    if (res.isError) return [];
    const parsed = parseResult(res);
    return parsed?.assets || parsed?.items || (Array.isArray(parsed) ? parsed : []);
  } catch {
    return [];
  }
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
    } catch (e) {
      // No Tangem Pay card is expected for a workshop wallet — don't fail the snapshot banner.
      if (role === 'pay' && /NO_PAY_ACCOUNT/.test(String(e.message))) return undefined;
      errors.push(`${role} (${roles[role]}): ${e.message}`); return undefined;
    }
  }
  let [bal, act, addr, pay, expressAssets] = await Promise.all([
    run('balances'), run('activity'), run('addresses'), run('pay'), loadExpressAssets(),
  ]);
  if (bal) bal = await attachOnChainBalances(bal, errors);
  const assets = bal ? normaliseAssets(bal) : [];
  const catalogue = { tokens: bal?.tokens, expressAssets };
  return {
    source: 'live', sample: false,
    wallet: { name: raw.balances?.walletName ?? raw.balances?.wallet?.name ?? 'Tangem Wallet (live)', id: raw.balances?.walletId ?? 'live' },
    fetchedAt: new Date().toISOString(),
    assets, activity: act ? await enrichActivityFees(normaliseActivity(act, catalogue)) : [], addresses: addr ? normaliseAddresses(addr) : normaliseAddresses(bal || {}),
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
