// Read-only fee enrichment for Express (and other) history rows.
// Network gas comes from a public RPC receipt (gasUsed * effectiveGasPrice).
// Provider spread is estimated as send value − receive value − gas, using
// prices at the transaction time when we can get them. It is not a billed fee.
import fs from 'node:fs';
import path from 'node:path';
import { getPrices } from './market.js';

const CACHE_PATH = path.join('logs', 'fee-cache.json');

const ETH_RPCS = [
  'https://ethereum.publicnode.com',
  'https://cloudflare-eth.com',
  'https://rpc.ankr.com/eth',
  'https://1rpc.io/eth',
  'https://eth.llamarpc.com',
];

const BN_PAIR = { ETH: 'ETHUSDT', BTC: 'BTCUSDT', USDC: 'USDCUSDT', USDT: 'USDTUSDT', SOL: 'SOLUSDT' };

function fromWei(wei) {
  const v = typeof wei === 'bigint' ? wei : BigInt(String(wei));
  const neg = v < 0n;
  const digits = (neg ? -v : v).toString();
  const pad = digits.padStart(19, '0');
  const n = Number(`${pad.slice(0, pad.length - 18)}.${pad.slice(pad.length - 18)}`);
  return neg ? -n : n;
}

function loadCache() {
  try {
    const j = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
    return j && typeof j === 'object' ? j : {};
  } catch {
    return {};
  }
}

function saveCache(cache) {
  try {
    fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2));
  } catch {}
}

async function rpcCall(urls, method, params) {
  let last;
  for (const url of urls) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!r.ok) { last = new Error(`HTTP ${r.status}`); continue; }
      const j = await r.json();
      if (j.error) { last = new Error(j.error.message || 'RPC error'); continue; }
      if (j.result == null) { last = new Error('empty result'); continue; }
      return j.result;
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error('All public RPCs failed');
}

function isEthPayin(row) {
  const hash = row?.payinHash;
  if (!hash || !/^0x[0-9a-fA-F]{64}$/.test(String(hash))) return false;
  const net = String(row.fromChain || row.chain || '').split(/→|->/)[0].trim().toLowerCase();
  return net === 'ethereum' || net === 'eth' || net.startsWith('ethereum');
}

export async function receiptGasEth(payinHash) {
  const receipt = await rpcCall(ETH_RPCS, 'eth_getTransactionReceipt', [payinHash]);
  if (!receipt?.gasUsed) throw new Error('No receipt');
  const gasUsed = BigInt(receipt.gasUsed);
  let price = receipt.effectiveGasPrice != null ? BigInt(receipt.effectiveGasPrice) : 0n;
  if (!price) {
    const tx = await rpcCall(ETH_RPCS, 'eth_getTransactionByHash', [payinHash]);
    if (tx?.gasPrice != null) price = BigInt(tx.gasPrice);
  }
  if (!price) throw new Error('No gas price on receipt');
  const wei = gasUsed * price;
  return {
    gasUsed: gasUsed.toString(),
    effectiveGasPrice: price.toString(),
    feeWei: wei.toString(),
    feeEth: fromWei(wei),
  };
}

async function binancePriceAt(symbol, iso) {
  const pair = BN_PAIR[String(symbol).toUpperCase()];
  if (!pair) return null;
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return null;
  const url = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=1m&startTime=${Math.max(0, ms - 60_000)}&limit=3`;
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`Binance HTTP ${r.status}`);
  const rows = await r.json();
  if (!Array.isArray(rows) || !rows.length) return null;
  let pick = rows[0];
  for (const k of rows) {
    const open = Number(k[0]);
    if (Number.isFinite(open) && open <= ms) pick = k;
  }
  const close = Number(pick[4]);
  return Number.isFinite(close) ? close : null;
}

async function historicalPrices(symbols, iso) {
  const out = {};
  let source = 'binance-klines';
  for (const s of symbols) {
    try {
      const p = await binancePriceAt(s, iso);
      if (p != null) out[s] = p;
    } catch {
      source = 'mixed';
    }
  }
  const missing = symbols.filter((s) => out[s] == null);
  if (missing.length) {
    try {
      const live = await getPrices(missing);
      for (const s of missing) {
        const v = live?.prices?.[s]?.price;
        if (v != null) out[s] = v;
      }
      source = Object.keys(out).length === missing.length ? (live?.source || 'live') : 'mixed-live';
    } catch {}
  }
  return { prices: out, source, at: iso };
}

const SPREAD_NOTE = 'Estimated provider spread (value sent − value received − network gas) using prices at the time of the swap when available. This is not a billed fee and can move if the rate or the reference prices change.';

function applyEconomics(row, gas, priced) {
  const feeEth = gas.feeEth;
  const ethPx = priced.prices.ETH ?? priced.prices[row.asset];
  const toPx = row.toAsset ? priced.prices[row.toAsset] : undefined;
  const feeUsd = ethPx != null && feeEth != null ? feeEth * ethPx : undefined;
  let spreadUsd;
  if (row.amount != null && ethPx != null && row.toAmount != null && toPx != null && feeUsd != null) {
    spreadUsd = row.amount * ethPx - row.toAmount * toPx - feeUsd;
  }
  return {
    ...row,
    fee: feeEth,
    feeUsd,
    feeAsset: 'ETH',
    spreadUsd,
    feeNote: SPREAD_NOTE,
    feeBreakdown: {
      gasEth: feeEth,
      gasUsd: feeUsd,
      spreadUsd,
      priceSource: priced.source,
      pricedAt: priced.at,
    },
  };
}

export async function enrichActivityFees(rows) {
  if (!Array.isArray(rows) || !rows.length) return rows || [];
  const cache = loadCache();
  let dirty = false;
  const out = [];
  for (const row of rows) {
    if (!isEthPayin(row)) {
      out.push(row);
      continue;
    }
    const key = String(row.payinHash).toLowerCase();
    try {
      let rec = cache[key];
      if (!rec?.feeEth) {
        const gas = await receiptGasEth(row.payinHash);
        const symbols = [...new Set([row.asset, row.toAsset, 'ETH'].filter(Boolean))];
        const priced = await historicalPrices(symbols, row.time || new Date().toISOString());
        rec = { ...gas, priced, cachedAt: new Date().toISOString() };
        cache[key] = rec;
        dirty = true;
      }
      out.push(applyEconomics(row, rec, rec.priced || { prices: {}, source: 'cache', at: row.time }));
    } catch (e) {
      out.push({ ...row, feeError: e && e.message ? e.message : 'fee lookup failed' });
    }
  }
  if (dirty) saveCache(cache);
  return out;
}

export async function lookupFee(input = {}) {
  const row = {
    payinHash: input.payinHash,
    fromChain: input.fromChain,
    chain: input.chain || input.fromChain,
    amount: input.fromAmount ?? input.amount,
    toAmount: input.toAmount,
    asset: input.fromSymbol || input.asset,
    toAsset: input.toSymbol || input.toAsset,
    time: input.time,
  };
  const enriched = await enrichActivityFees([row]);
  return (enriched && enriched[0]) || row;
}
