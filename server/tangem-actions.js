// Build schema-valid Tangem Express swap / send-transaction request args.
// Never calls intent_create or send_transaction — those stay behind a confirmed user click.
import { callTool, tools as listTools } from './mcp-client.js';
import { parseResult } from './adapter.js';

export const EXPRESS_ASSETS = {
  ETH: { symbol: 'ETH', network: 'ethereum', contractAddress: '0', chain: 'Ethereum', decimals: 18, tokenId: 'ethereum' },
  BTC: { symbol: 'BTC', network: 'bitcoin', contractAddress: '0', chain: 'Bitcoin', decimals: 8, tokenId: 'bitcoin' },
  USDC: { symbol: 'USDC', network: 'ethereum', contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', chain: 'Ethereum', decimals: 6, tokenId: null },
};

const CHAIN_NET = {
  ethereum: 'ethereum', eth: 'ethereum', ethereum: 'ethereum',
  bitcoin: 'bitcoin', btc: 'bitcoin',
  solana: 'solana', sol: 'solana',
  polygon: 'polygon', matic: 'polygon',
  arbitrum: 'arbitrum-one', 'arbitrum-one': 'arbitrum-one',
  base: 'base', optimism: 'optimism',
  'bnb chain': 'bsc', bsc: 'bsc',
};

export function networkIdOf(chain) {
  if (!chain) return undefined;
  const k = String(chain).trim().toLowerCase();
  return CHAIN_NET[k] || k.replace(/\s+/g, '-');
}

export function toMinor(amount, decimals) {
  const raw = String(amount ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) throw new Error(`Amount must be a decimal number, got ${raw}`);
  const d = Number(decimals);
  if (!Number.isInteger(d) || d < 0) throw new Error('Invalid decimals');
  const [i, f = ''] = raw.split('.');
  if (f.length > d) {
    const cut = f.slice(0, d);
    const next = f[d] || '0';
    let digits = `${i}${cut}`.replace(/^0+/, '') || '0';
    if (next >= '5') digits = (BigInt(digits) + 1n).toString();
    return digits;
  }
  const frac = f.padEnd(d, '0');
  return (`${i}${frac}`.replace(/^0+/, '') || '0');
}

export function fromMinor(raw, decimals) {
  if (raw == null || decimals == null) return undefined;
  const d = Number(decimals);
  if (!Number.isFinite(d) || d < 0) return undefined;
  const s = String(raw).trim();
  const neg = s.startsWith('-');
  const body = s.replace(/^-/, '');
  // Some providers return a dotted minor-unit string; treat it as a decimal in minor units.
  if (/^\d+\.\d+$/.test(body)) return (neg ? -1 : 1) * (Number(body) / 10 ** d);
  if (!/^\d+$/.test(body)) return undefined;
  const pad = (body.replace(/^0+/, '') || '0').padStart(d + 1, '0');
  const n = Number(d ? `${pad.slice(0, pad.length - d)}.${pad.slice(pad.length - d)}` : pad);
  return neg ? -n : n;
}

function toolOf(name) {
  return listTools().find((t) => t.name === name);
}

export function validateAgainstSchema(schema, data, path = 'args') {
  const errors = [];
  walk(schema, data, path, errors);
  return { ok: !errors.length, errors };
}

function walk(schema, data, path, errors) {
  if (!schema) return;
  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  if (data === undefined || data === null) {
    if (types.includes('null') && data === null) return;
    // required is checked by parent
    if (data === undefined) return;
  }
  if (types.length) {
    const typ = data === null ? 'null' : Array.isArray(data) ? 'array' : typeof data;
    const okType = types.some((t) => (t === 'integer' ? Number.isInteger(data) : t === 'number' ? typeof data === 'number' && Number.isFinite(data) : t === typ));
    if (!okType) {
      errors.push(`${path}: expected ${types.join('|')}, got ${typ}`);
      return;
    }
  }
  if (schema.enum && !schema.enum.includes(data)) errors.push(`${path}: expected one of ${schema.enum.join('|')}`);
  if (schema.pattern && typeof data === 'string' && !new RegExp(schema.pattern).test(data)) errors.push(`${path}: does not match ${schema.pattern}`);
  if (schema.minLength && typeof data === 'string' && data.length < schema.minLength) errors.push(`${path}: shorter than ${schema.minLength}`);
  if (schema.maxLength && typeof data === 'string' && data.length > schema.maxLength) errors.push(`${path}: longer than ${schema.maxLength}`);
  if (schema.type === 'object' || schema.properties) {
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const k of schema.required || []) {
        if (data[k] === undefined) errors.push(`${path}.${k}: required`);
      }
      for (const [k, sub] of Object.entries(schema.properties || {})) {
        if (data[k] !== undefined) walk(sub, data[k], `${path}.${k}`, errors);
      }
      if (schema.additionalProperties === false) {
        for (const k of Object.keys(data)) {
          if (!schema.properties?.[k]) errors.push(`${path}.${k}: unexpected property`);
        }
      }
    }
  }
  if (schema.type === 'array' && Array.isArray(data) && schema.items) {
    data.forEach((item, i) => walk(schema.items, item, `${path}[${i}]`, errors));
  }
}

function toolError(res) {
  if (!res?.isError) return null;
  const texts = (res.content || []).filter((c) => c.type === 'text').map((c) => c.text);
  return texts.join('\n') || 'Tangem tool error';
}

async function getTokens() {
  const res = await callTool('wallets__get_tokens', {});
  const err = toolError(res);
  if (err) throw new Error(err);
  const parsed = parseResult(res);
  return parsed?.tokens || [];
}

function tokenAddrs(token) {
  const raw = token?.addresses ?? token?.address ?? token?.walletAddress;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((a) => (typeof a === 'string' ? a : a?.address || a?.walletAddress)).filter((a) => typeof a === 'string' && a.length > 8);
}

function pickAddress(tokens, networkId, { preferBech32 = false } = {}) {
  const matches = tokens.filter((t) => t.networkId === networkId);
  const addrs = matches.flatMap(tokenAddrs);
  if (preferBech32) {
    const bc1 = addrs.find((a) => a.toLowerCase().startsWith('bc1'));
    if (bc1) return bc1;
  }
  return addrs[0];
}

function assetOf(symbol, chain, tokens) {
  const known = EXPRESS_ASSETS[String(symbol || '').toUpperCase()];
  const net = networkIdOf(chain) || known?.network;
  const tok = (tokens || []).find((t) => String(t.symbol).toUpperCase() === String(symbol).toUpperCase() && (!net || t.networkId === net));
  if (tok) {
    return {
      symbol: String(tok.symbol).toUpperCase(),
      network: tok.networkId,
      contractAddress: tok.contractAddress || tok.contract || '0',
      chain: chain || known?.chain || tok.networkId,
      decimals: tok.decimals,
      tokenId: tok.tokenId || null,
    };
  }
  if (known && (!net || known.network === net)) return { ...known };
  return null;
}

function pairKey(a) {
  return `${String(a?.network || '').toLowerCase()}|${String(a?.contractAddress || '0').toLowerCase()}`;
}

async function getPairs(fromAsset, toAsset) {
  const res = await callTool('express__pairs', {
    from: [{ network: fromAsset.network, contractAddress: fromAsset.contractAddress }],
    to: [{ network: toAsset.network, contractAddress: toAsset.contractAddress }],
  });
  const err = toolError(res);
  if (err) throw new Error(err);
  return parseResult(res)?.pairs || [];
}

async function quoteOne(provider, rateType, fromAsset, toAsset, fromMinor) {
  const args = {
    provider,
    rateType,
    from: { network: fromAsset.network, contractAddress: fromAsset.contractAddress, decimals: fromAsset.decimals, amount: fromMinor },
    to: { network: toAsset.network, contractAddress: toAsset.contractAddress, decimals: toAsset.decimals },
  };
  try {
    const res = await callTool('express__exchange_quote', args);
    const err = toolError(res);
    if (err) return { ok: false, provider, rateType, error: err };
    const q = parseResult(res);
    if (!q?.toAmount) return { ok: false, provider, rateType, error: 'Quote returned no toAmount' };
    const min = q.minAmount != null ? BigInt(String(q.minAmount)) : null;
    const max = q.maxAmount != null ? BigInt(String(q.maxAmount)) : null;
    const fromA = BigInt(String(q.fromAmount || fromMinor));
    if (min != null && fromA < min) return { ok: false, provider, rateType, error: `Below provider minimum (${fromMinor} < ${q.minAmount} minor units)`, quote: q };
    if (max != null && fromA > max) return { ok: false, provider, rateType, error: `Above provider maximum`, quote: q };
    return { ok: true, provider, rateType, quote: q };
  } catch (e) {
    return { ok: false, provider, rateType, error: e.message };
  }
}

function betterQuote(a, b) {
  if (!a?.ok) return b;
  if (!b?.ok) return a;
  try {
    return BigInt(b.quote.toAmount) > BigInt(a.quote.toAmount) ? b : a;
  } catch {
    return a;
  }
}

export async function prepareSwap({ fromSymbol, fromChain, toSymbol, toChain, fromAmount, sendNotification = true }) {
  if (!fromSymbol || !toSymbol || fromAmount == null) {
    return { ok: false, reason: 'Missing from/to asset or amount' };
  }
  const tokens = await getTokens();
  const fromAsset = assetOf(fromSymbol, fromChain, tokens);
  const toAsset = assetOf(toSymbol, toChain, tokens);
  if (!fromAsset) return { ok: false, reason: `Unknown source asset ${fromSymbol} on ${fromChain || 'this network'}` };
  if (!toAsset) return { ok: false, reason: `Unknown destination asset ${toSymbol} on ${toChain || 'this network'}` };

  const fromAddress = pickAddress(tokens, fromAsset.network);
  const payoutAddress = pickAddress(tokens, toAsset.network, { preferBech32: toAsset.network === 'bitcoin' }) || (fromAsset.network === toAsset.network ? fromAddress : undefined);
  if (!fromAddress) return { ok: false, reason: `No ${fromAsset.symbol} address in this wallet` };
  if (!payoutAddress) return { ok: false, reason: `No ${toAsset.symbol} payout address in this wallet for ${toAsset.network}` };

  let fromMinor;
  try { fromMinor = toMinor(fromAmount, fromAsset.decimals); }
  catch (e) { return { ok: false, reason: e.message }; }
  if (fromMinor === '0') return { ok: false, reason: 'Amount is zero' };

  let pairs;
  try { pairs = await getPairs(fromAsset, toAsset); }
  catch (e) { return { ok: false, reason: e.message }; }
  const route = (pairs || []).find((p) => pairKey(p.from) === pairKey(fromAsset) && pairKey(p.to) === pairKey(toAsset));
  if (!route || !route.providers?.length) {
    return { ok: false, reason: `Tangem Express has no route for ${fromAsset.symbol} (${fromAsset.network}) → ${toAsset.symbol} (${toAsset.network})` };
  }

  const jobs = [];
  for (const p of route.providers) {
    const types = p.rateTypes || [];
    const rateType = types.includes('float') ? 'float' : types.includes('fixed') ? 'fixed' : null;
    if (!rateType) continue;
    jobs.push(quoteOne(p.id, rateType, fromAsset, toAsset, fromMinor));
  }
  const settled = await Promise.allSettled(jobs);
  const results = settled.map((s, i) => (s.status === 'fulfilled' ? s.value : { ok: false, error: s.reason?.message || String(s.reason) }));
  const best = results.reduce((acc, r) => betterQuote(acc, r), null);
  if (!best?.ok) {
    const reasons = results.filter((r) => r && !r.ok).map((r) => `${r.provider || 'quote'}: ${r.error}`).slice(0, 4);
    return { ok: false, reason: reasons.length ? `No usable quote. ${reasons.join(' · ')}` : 'All Express quotes failed', quoteAttempts: results.map((r) => ({ provider: r.provider, rateType: r.rateType, ok: r.ok, error: r.error })) };
  }

  const q = best.quote;
  const rateType = best.rateType;
  const args = {
    fromAddress,
    payoutAddress,
    provider: best.provider,
    rateType,
    sendNotification: !!sendNotification,
    fromAsset: { contractAddress: fromAsset.contractAddress, network: fromAsset.network, decimals: fromAsset.decimals },
    toAsset: { contractAddress: toAsset.contractAddress, network: toAsset.network, decimals: toAsset.decimals },
  };
  // Float: fromAmount only. Fixed: the same side we sent to quote (fromAmount).
  args.fromAmount = String(q.fromAmount || fromMinor);

  const schema = toolOf('express__exchange_intent_create')?.inputSchema;
  const check = validateAgainstSchema(schema, args);
  if (!check.ok) return { ok: false, reason: `Args failed schema: ${check.errors.join('; ')}`, args, schemaErrors: check.errors };

  const toHuman = fromMinorFn(q.toAmount, q.toDecimals ?? toAsset.decimals);
  const fromHuman = fromMinorFn(args.fromAmount, q.fromDecimals ?? fromAsset.decimals);
  return {
    ok: true,
    tool: 'express__exchange_intent_create',
    args,
    schemaOk: true,
    display: {
      provider: best.provider,
      rateType,
      txType: q.txType,
      fromSymbol: fromAsset.symbol,
      toSymbol: toAsset.symbol,
      fromChain: fromAsset.chain,
      toChain: toAsset.chain,
      fromAmount: fromHuman,
      toAmount: toHuman,
      fromAmountMinor: args.fromAmount,
      toAmountMinor: String(q.toAmount),
      expiresAt: q.expiredAt || null,
      averageDuration: q.averageDuration ?? null,
      gas: q.gas || null,
      minAmount: q.minAmount || null,
      fromAddressHint: hint(fromAddress),
      payoutAddressHint: hint(payoutAddress),
    },
  };
}

const fromMinorFn = fromMinor;

function hint(addr) {
  if (!addr || addr.length < 10) return '***';
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export async function prepareSend({ symbol, chain, amount, toAddress, memo, comment, sendNotification = true }) {
  if (!toAddress || !String(toAddress).trim()) return { ok: false, reason: 'Recipient address is required' };
  if (amount == null || String(amount).trim() === '') return { ok: false, reason: 'Amount is required' };
  const tokens = await getTokens();
  const asset = assetOf(symbol, chain, tokens);
  if (!asset) return { ok: false, reason: `Unknown asset ${symbol} on ${chain || 'this network'}` };
  if (!asset.tokenId) return { ok: false, reason: `${asset.symbol} has no tokenId in get_tokens, so Tangem cannot send it as a custom token` };
  const fromAddress = pickAddress(tokens, asset.network, { preferBech32: asset.network === 'bitcoin' });
  if (!fromAddress) return { ok: false, reason: `No ${asset.symbol} address in this wallet` };

  // send_transaction amount is a decimal string with a dot, not minor units.
  let dec = String(amount).trim();
  if (!/^\d+(\.\d+)?$/.test(dec)) return { ok: false, reason: 'Amount must be a decimal number (dot separator)' };
  if (dec.startsWith('.')) dec = `0${dec}`;

  const request = {
    networkId: asset.network,
    tokenId: asset.tokenId,
    fromAddress,
    toAddress: String(toAddress).trim(),
    amount: dec,
    sendNotification: !!sendNotification,
  };
  if (memo) request.memo = String(memo);
  if (comment) request.comment = String(comment);

  const args = { request };
  const schema = toolOf('transactions__send_transaction')?.inputSchema;
  const check = validateAgainstSchema(schema, args);
  if (!check.ok) return { ok: false, reason: `Args failed schema: ${check.errors.join('; ')}`, args, schemaErrors: check.errors };

  return {
    ok: true,
    tool: 'transactions__send_transaction',
    args,
    schemaOk: true,
    display: {
      symbol: asset.symbol,
      chain: asset.chain,
      networkId: asset.network,
      tokenId: asset.tokenId,
      amount: dec,
      fromAddressHint: hint(fromAddress),
      toAddressHint: hint(request.toAddress),
    },
  };
}

export function toolErrorMessage(res) {
  return toolError(res);
}

const EXPLORER = {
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
  'bnb chain': (h) => `https://bscscan.com/tx/${encodeURIComponent(h)}`,
  avalanche: (h) => `https://snowtrace.io/tx/${encodeURIComponent(h)}`,
};

const EXPLORER_NAME = {
  ethereum: 'Etherscan', eth: 'Etherscan',
  bitcoin: 'mempool.space', btc: 'mempool.space',
  solana: 'Solscan', sol: 'Solscan',
  polygon: 'Polygonscan',
  'arbitrum-one': 'Arbiscan', arbitrum: 'Arbiscan',
  base: 'Basescan',
  optimism: 'Optimism Etherscan',
  bsc: 'BscScan', 'bnb chain': 'BscScan',
  avalanche: 'Snowtrace',
};

export function explorerUrl(network, hash) {
  if (!hash) return null;
  const key = String(network || '').trim().toLowerCase().replace(/\s+/g, '-');
  const fn = EXPLORER[key] || EXPLORER[networkIdOf(network)] || null;
  return fn ? fn(String(hash)) : null;
}

export function explorerName(network) {
  const key = String(network || '').trim().toLowerCase().replace(/\s+/g, '-');
  return EXPLORER_NAME[key] || EXPLORER_NAME[networkIdOf(network)] || 'block explorer';
}

const EXPRESS_DONE = new Set(['finished']);
const EXPRESS_FAIL = new Set(['failed', 'tx-failed', 'refunded', 'expired']);
const EXPRESS_WAIT = new Set(['preview', 'created']);
const EXPRESS_PROGRESS_LABEL = {
  waiting: 'Waiting for deposit',
  'waiting-tx-hash': 'Waiting for deposit',
  'exchange-tx-sent': 'Deposit sent',
  confirming: 'Confirming on-chain',
  exchanging: 'Exchanging',
  sending: 'Sending payout',
  verifying: 'Verifying',
};

function expressPhase(status) {
  const s = String(status || '').toLowerCase();
  if (EXPRESS_DONE.has(s)) return 'done';
  if (EXPRESS_FAIL.has(s)) return 'error';
  if (!s || EXPRESS_WAIT.has(s)) return 'pending';
  return 'progress';
}

function phaseLabel(phase, status) {
  if (phase === 'done') return 'Done';
  if (phase === 'error') {
    const s = String(status || '').toLowerCase();
    if (s === 'expired') return 'Expired';
    if (s === 'refunded') return 'Refunded';
    return 'Failed';
  }
  if (phase === 'pending') return 'Waiting for approval in Tangem app';
  return EXPRESS_PROGRESS_LABEL[String(status || '').toLowerCase()] || 'In progress';
}

function hashLink(network, hash, fallbackUrl) {
  if (!hash && !fallbackUrl) return null;
  const url = fallbackUrl || explorerUrl(network, hash);
  if (!hash && url) return { hash: null, url, label: 'Open details' };
  return { hash, url, label: explorerName(network) };
}

function safeCall(name, args) {
  return callTool(name, args).catch((e) => ({ isError: true, content: [{ type: 'text', text: e.message }] }));
}

function viewFromSend(st, network) {
  const status = String(st?.status || '').toUpperCase();
  const phase = status === 'COMPLETED' ? 'done' : status === 'CREATED' ? 'pending' : (status ? 'error' : 'pending');
  const txHash = st?.txHash || null;
  const link = hashLink(network, txHash);
  return {
    ok: true,
    kind: 'send',
    phase,
    status: status || 'CREATED',
    label: phaseLabel(phase, status),
    message: phase === 'error' ? (st?.message || st?.error || `Unexpected status ${status}`) : (phase === 'done' ? 'The Tangem app reported a signed transaction. Confirm it in the explorer — the network may still be catching up.' : null),
    txHash,
    explorerUrl: link?.url || null,
    explorerLabel: link?.label || null,
    links: link?.url ? [link] : [],
    completedAt: st?.completedAt || null,
    createdAt: st?.createdAt || null,
    intentIdHint: st?.intentId ? hint(String(st.intentId)) : undefined,
  };
}

function viewFromExpress(intent, tx, st, networks) {
  const fromNet = st?.fromNetwork || tx?.fromNetwork || intent?.fromNetwork || networks?.network;
  const toNet = st?.toNetwork || tx?.toNetwork || intent?.toNetwork || networks?.toNetwork;
  const status = st?.status || tx?.status || (tx ? 'created' : 'CREATED');
  const phase = tx || st ? expressPhase(status) : 'pending';
  const payinHash = st?.payinHash || tx?.payinHash || null;
  const payoutHash = st?.payoutHash || tx?.payoutHash || null;
  const primaryHash = payoutHash || payinHash;
  const external = st?.externalTxUrl || tx?.externalTxUrl || null;
  const links = [];
  if (payinHash) links.push({ ...hashLink(fromNet, payinHash), role: 'Deposit' });
  if (payoutHash) links.push({ ...hashLink(toNet, payoutHash), role: 'Payout' });
  if (external && !links.some((l) => l.url === external)) links.push({ hash: null, url: external, label: 'Provider details', role: 'Provider' });
  const failMsg = phase === 'error'
    ? (st?.error || tx?.error || `Express status: ${status}`)
    : null;
  return {
    ok: true,
    kind: 'swap',
    phase,
    status,
    label: phaseLabel(phase, status),
    message: failMsg || (phase === 'done' ? 'The exchange has finished. Check the payout in the explorer.' : null),
    txHash: primaryHash,
    payinHash,
    payoutHash,
    txIdHint: (st?.txId || tx?.txId) ? hint(String(st?.txId || tx?.txId)) : null,
    explorerUrl: (links.find((l) => l.hash === primaryHash) || links[0])?.url || external || null,
    explorerLabel: (links.find((l) => l.hash === primaryHash) || links[0])?.label || null,
    links,
    provider: st?.provider || tx?.provider || intent?.provider || null,
    completedAt: phase === 'done' ? (st?.updatedAt || tx?.updatedAt || null) : null,
    createdAt: st?.createdAt || intent?.createdAt || null,
  };
}

export async function checkIntent(intentId, opts = {}) {
  if (!intentId) return { ok: false, phase: 'error', label: 'Error', reason: 'No intent id', message: 'No intent id' };
  const kind = opts.kind === 'send' || opts.kind === 'swap' ? opts.kind : null;
  const networks = { network: opts.network, toNetwork: opts.toNetwork };
  const out = { intentIdHint: hint(String(intentId)) };

  // Swaps: express__exchange_intent (by intentId), then express__exchange_status
  // with a txId that tool returned — never invent a txId. Sends use
  // transactions__get_transaction_status only.
  if (kind !== 'send') {
    const exRes = await safeCall('express__exchange_intent', { intentId });
    const exErr = toolError(exRes);
    if (!exErr) {
      const parsed = parseResult(exRes) || {};
      out.expressIntent = {
        hasIntent: !!parsed.intent,
        transactionCount: Array.isArray(parsed.transactions) ? parsed.transactions.length : 0,
      };
      const tx = Array.isArray(parsed.transactions) && parsed.transactions.length ? parsed.transactions[0] : null;
      let st = null;
      const txId = tx?.txId || tx?.id;
      if (txId) {
        const stRes = await safeCall('express__exchange_status', { txId });
        const stErr = toolError(stRes);
        if (!stErr) {
          st = parseResult(stRes);
          out.expressStatus = { status: st?.status, txIdHint: hint(String(txId)) };
        } else {
          out.expressStatusError = stErr;
        }
      }
      Object.assign(out, viewFromExpress(parsed.intent, tx, st, networks));
      return out;
    }
    out.expressIntentError = exErr;
    if (kind === 'swap') {
      return { ...out, ok: false, phase: 'error', label: 'Error', reason: exErr, message: exErr };
    }
  }

  const statusRes = await safeCall('transactions__get_transaction_status', { intentId });
  const statusErr = toolError(statusRes);
  if (!statusErr) {
    const st = parseResult(statusRes);
    out.transactionStatus = { status: st?.status, hasTxHash: !!st?.txHash };
    Object.assign(out, viewFromSend(st, networks.network));
    return out;
  }
  out.transactionStatusError = statusErr;
  const reason = [out.expressIntentError, statusErr].filter(Boolean).join(' · ') || 'Status tools returned nothing';
  return { ...out, ok: false, phase: 'error', label: 'Error', reason, message: reason };
}


export const WRITE_TOOLS = new Set(['express__exchange_intent_create', 'transactions__send_transaction']);
