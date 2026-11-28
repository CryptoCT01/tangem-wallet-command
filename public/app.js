// Tangem Wallet Command — frontend (vanilla JS, no build step).
// Consumes the normalised WalletSnapshot from /api/snapshot (demo | live | import).
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (p, opt = {}) => { const r = await fetch(p, { ...opt, headers: { 'content-type': 'application/json' }, body: opt.body ? JSON.stringify(opt.body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { status: r.status, body: j }); return j; };
const usd = (v, d) => v === undefined || v === null || !isFinite(v) ? '—' : (Math.abs(v) >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : Math.abs(v) >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : '$' + Number(v).toLocaleString('en-GB', { minimumFractionDigits: d ?? (Math.abs(v) < 1 && v !== 0 ? 4 : 2), maximumFractionDigits: d ?? (Math.abs(v) < 1 && v !== 0 ? 4 : 2) }));
const pct = (v, sign = true) => v === undefined || v === null || !isFinite(v) ? '—' : (sign && v > 0 ? '+' : '') + v.toFixed(2) + '%';
const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'muted');
const amt = (v) => { if (v === undefined || v === null || v === '') return '—'; const n = Number(v); if (!Number.isFinite(n)) return '—'; const frac = Math.abs(n) === 0 ? 0 : Math.abs(n) < 1 ? 8 : Math.abs(n) < 1000 ? 4 : 2; return n.toLocaleString('en-GB', { maximumFractionDigits: frac }); };
const ago = (iso) => { if (!iso) return '—'; const s = (Date.now() - new Date(iso)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago'; return Math.floor(s / 86400) + 'd ago'; };
const fmtTime = (iso) => iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); };
function prefersReduce() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } }
const countUpPrev = {};
function countUp(el, value, fmt, ms = 700) {
  if (!el) return;
  const key = el.id || '_';
  const prev = countUpPrev[key];
  countUpPrev[key] = value;
  if (value == null || !isFinite(value)) { el.textContent = '—'; return; }
  if (prev == null || prev === value || prefersReduce()) { el.textContent = fmt(value); return; }
  const from = prev, t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(from + (value - from) * e);
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function sparkSvg(values, w = 72, h = 22, color = 'currentColor') {
  if (!values || values.length < 3) return '';
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const step = Math.max(1, Math.floor(values.length / 64));
  const pts = values.filter((_, i) => i % step === 0 || i === values.length - 1);
  const d = pts.map((v, i) => `${(i / (pts.length - 1)) * w},${(h - 1.5) - ((v - min) / span) * (h - 3)}`).join(' ');
  const last = pts[pts.length - 1], first = pts[0];
  const up = last >= first;
  const col = color === 'auto' ? (up ? 'var(--green)' : 'var(--red)') : color;
  return `<svg class="spark-line" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline fill="none" stroke="${col}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" points="${d}"/></svg>`;
}
function portfolioSpark(hours) {
  const assets = (S.assets || []).filter((a) => a.verified !== false && a.amount && S.prices[a.symbol]?.sparkline?.length > 8);
  if (!assets.length) return null;
  const len = Math.min(...assets.map((a) => S.prices[a.symbol].sparkline.length));
  const take = Math.min(hours || len, len);
  const pts = [];
  for (let i = len - take; i < len; i++) {
    let sum = 0;
    for (const a of assets) sum += a.amount * S.prices[a.symbol].sparkline[i];
    pts.push(sum);
  }
  return pts.length > 3 ? pts : null;
}


const STABLES = new Set(['USDC', 'USDT', 'DAI', 'FDUSD', 'PYUSD', 'USDE', 'TUSD', 'USDP', 'EURC', 'USDS', 'GHO', 'FRAX']);
const MAJORS = new Set(['BTC', 'ETH', 'SOL', 'USDT', 'USDC', 'BNB', 'XRP', 'TON', 'TRX', 'POL', 'DAI']);
const COLORS = ['#e8b84a', '#3ee8f0', '#b794ff', '#3dff9c', '#f0a030', '#ff5d6c', '#7af4f8', '#f3d27a', '#8aa4ff', '#ff9ad5', '#9aa6bb', '#5bd1a0'];
const STAKEABLE_IN_APP = new Set(['SOL', 'POL', 'TRX', 'TON', 'ATOM', 'ADA', 'AVAX', 'BNB', 'DOT', 'NEAR', 'APT', 'ETH']);

// ── settings (persisted in localStorage) ─────────────────────────────────────
const DEFAULT_RULES = {
  largeOutflow: { on: true, usd: 1000, pct: 10 },
  airdrop: { on: true },
  unverified: { on: true },
  newCounterparty: { on: true, minUsd: 500 },
  spike: { on: true, factor: 3 },
  concentration: { on: true, pct: 60 },
  dust: { on: true, usd: 5 },
};
const S = {
  mode: 'demo', snap: null, prices: {}, priceSource: '—', pricesAt: null, assets: [], yields: null, mcp: { status: 'disconnected' },
  targets: JSON.parse(localStorage.getItem('twc.targets') || 'null'),
  band: Number(localStorage.getItem('twc.band') || 5),
  rules: { ...DEFAULT_RULES, ...JSON.parse(localStorage.getItem('twc.rules') || '{}') },
  actFilter: { type: 'all', chain: 'all', asset: 'all', range: 'all', q: '' },
  tab: 'health',
};
const saveSettings = () => { localStorage.setItem('twc.targets', JSON.stringify(S.targets)); localStorage.setItem('twc.band', S.band); localStorage.setItem('twc.rules', JSON.stringify(S.rules)); };

const REQ_KEY = 'twc.localRequests';
function titleLocalChain(c) {
  if (!c) return '';
  const s = String(c);
  const m = { eth: 'Ethereum', ethereum: 'Ethereum', btc: 'Bitcoin', bitcoin: 'Bitcoin', sol: 'Solana', solana: 'Solana' };
  return m[s.toLowerCase()] || s.charAt(0).toUpperCase() + s.slice(1);
}
function loadLocalRequests() {
  try {
    const rows = JSON.parse(localStorage.getItem(REQ_KEY) || '[]');
    return Array.isArray(rows) ? rows : [];
  } catch { return []; }
}
function saveLocalRequest(rec) {
  if (!rec || !(rec.intentId || rec.id)) return rec;
  const all = loadLocalRequests();
  const key = rec.intentId || rec.id;
  const i = all.findIndex((r) => (r.intentId || r.id) === key);
  const row = { ...(i >= 0 ? all[i] : {}), ...rec, id: key, updatedAt: new Date().toISOString() };
  if (!row.createdAt) row.createdAt = row.updatedAt;
  if (i >= 0) all[i] = row; else all.unshift(row);
  localStorage.setItem(REQ_KEY, JSON.stringify(all.slice(0, 80)));
  return row;
}
function localRequestActivity() {
  return loadLocalRequests().map((r) => ({
    id: r.txHash || r.payinHash || r.intentId || r.id,
    hash: r.txHash || r.payoutHash || r.payinHash,
    time: r.completedAt || r.createdAt || r.updatedAt,
    type: r.kind === 'send' ? 'send' : 'swap',
    chain: (r.fromChain && r.toChain) ? `${titleLocalChain(r.fromChain)} → ${titleLocalChain(r.toChain)}` : (r.chain || r.toChain || r.fromChain || ''),
    asset: r.fromSymbol || r.asset || '?',
    amount: r.fromAmount ?? r.amount,
    toAsset: r.toSymbol,
    toAmount: r.toAmount,
    provider: r.provider,
    status: r.phase === 'done' ? 'finished' : r.phase === 'error' ? 'failed' : (r.status || 'pending'),
    note: r.phase === 'done' ? 'Recorded from this dashboard' : (r.label || 'Request'),
    explorerUrl: r.explorerUrl,
    payinHash: r.payinHash,
    payoutHash: r.payoutHash || r.txHash,
    payinExplorerUrl: r.payinExplorerUrl || (r.payinHash && /0x[a-fA-F0-9]+/.test(String(r.payinHash)) ? `https://etherscan.io/tx/${r.payinHash}` : undefined),
    payoutExplorerUrl: r.payoutExplorerUrl || r.explorerUrl,
    externalTxUrl: r.externalTxUrl,
    local: true,
  }));
}
function mergedActivity() {
  const live = S.snap?.activity || [];
  const local = localRequestActivity();
  const seen = new Set(live.map((t) => String(t.hash || t.id || '')).filter(Boolean));
  const extra = local.filter((t) => !seen.has(String(t.hash || '')) && !seen.has(String(t.id || '')));
  return [...extra, ...live].sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
}

// ── analysis ─────────────────────────────────────────────────────────────────
const SCAM_RX = /(https?:|www\.|\.(com|io|app|xyz|org|net|site|top|vip|live|gift|claim|cc|me)\b|claim|reward|visit|voucher|bonus|airdrop|free\s|gift|\$\s?\d)/i;
function classify(a) {
  const flags = [];
  const text = `${a.name} ${a.symbol}`;
  if (SCAM_RX.test(text)) flags.push({ k: 'scam', why: 'Name contains a link or a "claim / reward / visit" lure — classic scam-token pattern. Never visit the site or approve anything it asks.' });
  else if (a.verified === false && MAJORS.has(a.symbol)) flags.push({ k: 'scam', why: `Pretends to be ${a.symbol} but is not the verified contract — an impersonation token.` });
  if (!flags.length && (a.priceUsd === null || a.priceUsd === undefined) && a.verified !== true) flags.push({ k: 'unknown', why: 'No market price and not on a verified token list — treat as worthless until proven otherwise.' });
  if (!flags.length && a.valueUsd > 0 && a.valueUsd < S.rules.dust.usd) flags.push({ k: 'dust', why: `Worth under ${usd(S.rules.dust.usd, 0)} — dust. Often not worth the network fee to move.` });
  return flags;
}

function enrich() {
  const snap = S.snap; if (!snap) return;
  S.assets = snap.assets.map((a) => {
    const p = S.prices[a.symbol];
    const scamish = a.verified === false;
    const priceUsd = a.priceUsd !== undefined && (a.priceUsd === null || a.priceUsd === 0 || scamish) ? a.priceUsd : (p?.price ?? a.priceUsd);
    const valueUsd = priceUsd ? a.amount * priceUsd : (a.valueUsd ?? 0);
    const x = { ...a, priceUsd, valueUsd: scamish ? 0 : valueUsd, ch24: scamish ? null : p?.ch24, ch7: scamish ? null : p?.ch7, image: scamish ? null : p?.image };
    x.flags = classify(x);
    return x;
  }).sort((a, b) => b.valueUsd - a.valueUsd);
  const total = S.assets.reduce((s, a) => s + (a.valueUsd || 0), 0);
  S.assets.forEach((a) => (a.weight = total ? (a.valueUsd / total) * 100 : 0));
  const prev = (k) => S.assets.reduce((s, a) => s + (a[k] != null ? a.valueUsd / (1 + a[k] / 100) : a.valueUsd), 0);
  const p24 = prev('ch24'), p7 = prev('ch7');
  S.total = total;
  S.ch24 = p24 ? ((total - p24) / p24) * 100 : 0; S.ch24usd = total - p24;
  S.ch7 = p7 ? ((total - p7) / p7) * 100 : 0; S.ch7usd = total - p7;
  S.bySymbol = groupBy(S.assets.filter((a) => a.valueUsd > 0), (a) => a.symbol);
  S.byChain = groupBy(S.assets.filter((a) => a.valueUsd > 0), (a) => a.chain);
  S.alerts = guardian();
  S.health = healthScore();
}
function groupBy(list, key) {
  const m = {}; for (const a of list) { const k = key(a); m[k] = m[k] || { key: k, value: 0, items: [] }; m[k].value += a.valueUsd; m[k].items.push(a); }
  return Object.values(m).sort((a, b) => b.value - a.value);
}
function healthScore() {
  let s = 100; const why = [];
  const scams = S.assets.filter((a) => a.flags.some((f) => f.k === 'scam')).length;
  const unknown = S.assets.filter((a) => a.flags.some((f) => f.k === 'unknown')).length;
  const dust = S.assets.filter((a) => a.flags.some((f) => f.k === 'dust')).length;
  if (scams) { s -= 20; why.push(`−20 scam token${scams > 1 ? 's' : ''} present`); }
  if (unknown) { s -= Math.min(10, unknown * 5); why.push(`−${Math.min(10, unknown * 5)} unknown token${unknown > 1 ? 's' : ''}`); }
  if (dust) { s -= 3; why.push('−3 dust balances'); }
  const top = S.bySymbol[0]; if (top && top.value / S.total * 100 > S.rules.concentration.pct) { s -= 12; why.push(`−12 ${top.key} is ${(top.value / S.total * 100).toFixed(0)}% of the wallet`); }
  const stable = S.assets.filter((a) => STABLES.has(a.symbol) && a.verified !== false).reduce((x, a) => x + a.valueUsd, 0) / (S.total || 1) * 100;
  if (stable < 5) { s -= 5; why.push('−5 under 5% in stablecoins'); }
  const high = S.alerts.filter((a) => a.sev === 'high').length; if (high) { s -= Math.min(15, high * 5); why.push(`−${Math.min(15, high * 5)} open high-severity guardian alerts`); }
  return { score: Math.max(0, s), why, stable };
}

function guardian() {
  const R = S.rules, out = [], acts = S.snap?.activity || [], now = Date.now();
  const priceOf = (sym) => S.prices[sym]?.price;
  const val = (t) => t.valueUsd ?? (t.amount && priceOf(t.asset) ? t.amount * priceOf(t.asset) : undefined);
  const recent = acts.filter((t) => t.time && now - new Date(t.time) < 7 * 864e5);
  if (R.largeOutflow.on) for (const t of recent.filter((t) => t.type === 'send')) {
    const v = val(t); if (v === undefined) continue;
    const share = (v / ((S.total || 0) + v)) * 100;
    if (v >= R.largeOutflow.usd || share >= R.largeOutflow.pct) out.push({ sev: v >= R.largeOutflow.usd * 2 || share >= R.largeOutflow.pct * 2 ? 'high' : 'med', time: t.time, rule: 'Large outflow',
      title: `${amt(t.amount)} ${t.asset} (${usd(v, 0)}) left the wallet`,
      text: `That's about ${share.toFixed(0)}% of your wallet, sent on ${t.chain} to ${t.counterparty || 'an address'}${t.note ? ' — ' + t.note.toLowerCase() : ''}. If you made this transfer, all good. If not, someone may have tricked you into signing it.`,
      todo: 'Recognise it? Mark as known. If not: revoke connected agents/dApps in Settings → Connections.' });
  }
  if (R.airdrop.on) for (const t of recent.filter((t) => t.type === 'receive')) {
    const a = S.assets.find((x) => x.symbol === t.asset && x.chain === t.chain && x.verified === false) || S.assets.find((x) => x.symbol === t.asset && x.chain === t.chain) || S.assets.find((x) => x.symbol === t.asset);
    const suspicious = t.tokenVerified === false || t.valueUsd === 0 || (t.valueUsd === null && !S.prices[t.asset]) || a?.flags?.some((f) => f.k === 'scam' || f.k === 'unknown');
    if (!suspicious) continue;
    const scam = a?.flags?.some((f) => f.k === 'scam');
    out.push({ sev: scam ? 'high' : 'med', time: t.time, rule: 'New token airdrop',
      title: `Unrequested token appeared: ${amt(t.amount)} ${t.asset}${a && a.name !== t.asset ? ` ("${a.name}")` : ''}`,
      text: scam ? `Someone sent you a token whose name points to a website. This is a well-known scam: the site asks you to "claim" and then drains your wallet. The tokens themselves are worthless.` : `A token you never bought arrived on ${t.chain}. It has no reliable price. Most unsolicited airdrops are spam or bait.`,
      todo: 'Do not visit any link in its name, do not swap or approve it. Hide it in the Tangem app.' });
  }
  if (R.unverified.on) for (const a of S.assets.filter((a) => a.flags.some((f) => f.k === 'scam') && !out.some((o) => o.title.includes(a.symbol) && o.rule === 'New token airdrop'))) {
    out.push({ sev: 'high', time: S.snap.fetchedAt, rule: 'Scam-looking token', title: `${a.symbol} on ${a.chain} looks like a scam token`, text: a.flags[0].why, todo: 'Hide it in the Tangem app and never interact with it.' });
  }
  if (R.newCounterparty.on) {
    const older = new Set(acts.filter((t) => now - new Date(t.time) >= 7 * 864e5).map((t) => t.counterparty));
    for (const t of recent.filter((t) => t.type === 'send' && t.counterparty && !older.has(t.counterparty))) {
      const v = val(t); if (v === undefined || v < R.newCounterparty.minUsd) continue;
      if (out.some((o) => o.time === t.time && o.rule === 'Large outflow')) { const o = out.find((o) => o.time === t.time); o.text += ' It also went to an address you have never sent to before.'; continue; }
      out.push({ sev: 'med', time: t.time, rule: 'New recipient', title: `First-ever payment to ${t.counterparty}`, text: `You sent ${usd(v, 0)} of ${t.asset} to an address with no previous history in this wallet. Address-poisoning scams rely on look-alike addresses.`, todo: 'Check the full address (first and last 6 characters) against the one you meant to use.' });
    }
  }
  if (R.spike.on && acts.length > 5) {
    const day = acts.filter((t) => now - new Date(t.time) < 864e5).length;
    const span = Math.max(1, (now - new Date(acts[acts.length - 1].time)) / 864e5);
    const avg = acts.length / span;
    if (day >= Math.max(3, avg * R.spike.factor)) out.push({ sev: 'med', time: new Date().toISOString(), rule: 'Unusual activity', title: `${day} transactions in the last 24h (normal ≈ ${avg.toFixed(1)}/day)`, text: `Activity is ${(day / avg).toFixed(1)}× your usual pace. Bursts like this can mean a compromised connected app or a spam-token campaign.`, todo: 'Review the last 24h in the Activity tab.' });
  }
  if (R.concentration.on) { const top = S.bySymbol[0]; const w = top ? top.value / S.total * 100 : 0; if (w > R.concentration.pct) out.push({ sev: 'low', time: S.snap.fetchedAt, rule: 'Concentration', title: `${top.key} is ${w.toFixed(0)}% of your wallet`, text: `One asset dominates. A 20% drop in ${top.key} would cut your wallet by about ${usd(top.value * 0.2, 0)}.`, todo: 'See the Rebalance tab for a draft plan.' }); }
  if (R.dust.on) { const d = S.assets.filter((a) => a.flags.some((f) => f.k === 'dust')); if (d.length) out.push({ sev: 'low', time: S.snap.fetchedAt, rule: 'Dust', title: `${d.length} dust balance${d.length > 1 ? 's' : ''}: ${d.map((x) => x.symbol).join(', ')}`, text: 'Tiny balances clutter the wallet. Moving them usually costs more in fees than they are worth.', todo: 'Leave them or hide them in the app.' }); }
  const rank = { high: 0, med: 1, low: 2 };
  return out.sort((a, b) => rank[a.sev] - rank[b.sev] || String(b.time).localeCompare(String(a.time)));
}

// ── charts (hand-rolled SVG) ─────────────────────────────────────────────────
function donut(parts, size = 170, center = '') {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1, r = size / 2 - 14, c = 2 * Math.PI * r;
  let off = 0;
  const segs = parts.map((p, i) => { const len = (p.value / total) * c; const s = `<circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${COLORS[i % COLORS.length]}" stroke-width="16" stroke-dasharray="${Math.max(0, len - 2)} ${c}" stroke-dashoffset="${-off}" style="filter:drop-shadow(0 0 4px ${COLORS[i % COLORS.length]}66)"/>`; off += len; return s; }).join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;transform:rotate(-90deg)"><circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="rgba(255,255,255,.05)" stroke-width="16"/>${segs}</svg>${center}`;
}
function ring(v, color, size = 92, label = '') {
  const r = size / 2 - 8, c = 2 * Math.PI * r;
  return `<div style="position:relative;width:${size}px;height:${size}px;flex-shrink:0"><svg width="${size}" height="${size}" style="transform:rotate(-90deg)"><circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="8"/><circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(v / 100) * c} ${c}" style="filter:drop-shadow(0 0 6px ${color})"/></svg><div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center"><div><div style="font-family:var(--mono);font-weight:800;font-size:${size / 4.2}px">${Math.round(v)}</div><div class="m-l">${label}</div></div></div></div>`;
}
const tokIc = (a, i = 0) => `<div class="tok-ic" style="background:${a.image ? 'transparent' : COLORS[i % COLORS.length]}">${a.image ? `<img src="${esc(a.image)}" alt="">` : esc(a.symbol.slice(0, 3))}</div>`;
const panel = (o) => `<div class="panel ${o.cls || ''} ${o.span || ''}"><div class="ph"><div class="ph-l">${o.dot ? `<span class="dot ${o.dot}"></span>` : ''}<div><div class="ph-t">${o.title}${o.info ? infoBtn(o.info) : ''}</div>${o.sub ? `<div class="ph-s">${o.sub}</div>` : ''}</div></div><div class="ph-r">${o.right || ''}</div></div><div class="pb">${o.body}</div>${o.wm ? `<div class="watermark">${o.wm}</div>` : ''}</div>`;
const sampleChip = () => (S.snap?.sample ? '<span class="chip example">Sample data</span>' : S.mode === 'import' ? '<span class="chip purple">Imported</span>' : '<span class="chip green">Live · Tangem MCP</span>');
const PRICE_LABEL = { coingecko: 'CoinGecko', binance: 'Binance', 'coingecko-stale': 'CoinGecko (cached)', 'binance-stale': 'Binance (cached)', fallback: 'Offline fallback', unavailable: 'Unavailable', none: '—', '—': '—' };
const infoBtn = (id) => `<button type="button" class="info-btn" data-info="${esc(id)}" aria-label="About ${esc((INFO[id] && INFO[id].title) || id)}" aria-haspopup="dialog" aria-controls="infoPop">i</button>`;
const tabIntro = (id, title, blurb) => `<div class="tab-intro"><div><h2>${esc(title)}${infoBtn(id)}</h2><p>${esc(blurb)}</p></div></div>`;
function priceAgeText() {
  const src = PRICE_LABEL[S.priceSource] || S.priceSource || '—';
  if (!S.pricesAt) return `Prices · ${src}`;
  const s = Math.max(0, Math.round((Date.now() - S.pricesAt) / 1000));
  const age = s < 5 ? 'just now' : s < 60 ? `updated ${s}s ago` : s < 3600 ? `updated ${Math.floor(s / 60)}m ago` : `updated ${Math.floor(s / 3600)}h ago`;
  return `Prices · ${src} · ${age}`;
}
function paintPriceAge() { const el = $('#priceAge'); if (el) el.textContent = priceAgeText(); }

const INFO = {
  ticker: { kicker: 'Prices', title: 'The price ticker', body: [
    'This strip shows the latest USD price and 24-hour change for each token in the wallet you are viewing. It scrolls for readability; the numbers themselves refresh automatically every 60 seconds.',
    'Prices come from the dashboard server at /api/prices. That endpoint calls CoinGecko’s free public market API (no key). If CoinGecko is rate-limited or down, it tries Binance’s public 24-hour ticker. Only if both fail does it use a built-in offline table, clearly labelled “Offline fallback”.',
    'The figure in the header and the Holdings table use the same prices. In Demo mode the balances are sample data; the prices on top of them are still live market prices when the network is available.',
  ]},
  health: { kicker: '01 · Wallet health', title: 'What this tab shows', body: [
    'A snapshot of the wallet: total value, 24-hour and 7-day change, a 0–100 health score, allocation by token and network, every holding, and flags for dust, unknown or scam-looking tokens.',
    'In Live mode, balances come from the Tangem MCP (the balances tool, once connected). In Demo mode you are looking at a fictional sample wallet, clearly labelled. Prices and 24h/7d changes come from CoinGecko (or Binance if CoinGecko is unavailable).',
    'The health score starts at 100 and subtracts points for issues the Guardian and token classifier find. It is a local checklist, not a credit rating. Swaps suggested elsewhere in the app are drafts only — nothing moves until you approve it on your Tangem card.',
  ]},
  'wallet-value': { kicker: 'Wallet health', title: 'Wallet value & health score', body: [
    'Total value is amount × live USD price for each verified token, then summed. 24-hour and 7-day changes are weighted from each token’s market move. Scam-looking and unverified impersonation tokens are valued at $0 so they cannot inflate the total.',
    'The score starts at 100. Deductions: −20 if any scam-looking token is present; −5 per unknown token (max −10); −3 for dust balances; −12 if one asset is above your concentration threshold (default 60%); −5 if less than 5% is in major stablecoins; and up to −15 for open high-severity Guardian alerts.',
    'Data: Tangem MCP balances in Live mode, or the bundled sample wallet in Demo. Prices: CoinGecko / Binance via this app’s server.',
  ]},
  'allocation-token': { kicker: 'Wallet health', title: 'Allocation by token', body: [
    'Each slice is that token’s share of the current wallet value, using the same live prices as the ticker. “Other” groups the long tail after the seven largest holdings. Scam-looking tokens are excluded from the value, so they do not appear as a slice.',
  ]},
  'allocation-network': { kicker: 'Wallet health', title: 'Allocation by network', body: [
    'The same wallet value, grouped by chain (Bitcoin, Ethereum, Solana, and so on). The addresses note counts distinct addresses returned by the wallet snapshot — in Live mode that comes from the Tangem MCP addresses tool, when it is mapped.',
  ]},
  holdings: { kicker: 'Wallet health', title: 'Holdings', body: [
    'Every token in the snapshot: amount, live price, value, 24-hour and 7-day change, weight, and a status chip (ok, dust, unknown or scam).',
    'The “prices:” subtitle tells you which source last succeeded — CoinGecko, Binance, a cached copy, or the offline fallback. Amounts come from the Tangem MCP in Live mode, or from the sample wallet in Demo.',
  ]},
  'token-flags': { kicker: 'Wallet health', title: 'Token flags', body: [
    'A local classifier, not a third-party security API. “Scam” means the name looks like a claim/reward lure or contains a website. “Unknown” means there is no market price and the token is not marked verified. “Dust” means the position is under your dust threshold (default $5).',
    'These flags also feed the health score and Guardian airdrop rule. They cannot move funds. Hide or ignore a token in the Tangem app if you do not trust it — never visit a link in its name.',
  ]},
  'tangem-pay': { kicker: 'Wallet health', title: 'Tangem Pay', body: [
    'A read-only view of the Tangem Pay card balance and recent merchants, when the MCP exposes a Pay tool. The dashboard never sees the card number, CVV or PIN, and it cannot make card payments.',
  ]},
  activity: { kicker: '02 · Activity & tax', title: 'What this tab shows', body: [
    'Your send, receive and swap history with fiat values, filters, a per-asset tax summary, and a CSV export (Koinly / CoinTracker friendly).',
    'In Live mode the list comes from the Tangem MCP activity tool. In Demo mode it is fictional sample activity, labelled as such. If a transaction has no historical fiat value, the app estimates one at today’s price and marks it with ≈ — check those before filing.',
    'Swaps usually count as disposals for capital-gains purposes. This is a helper, not tax advice.',
  ]},
  'tx-history': { kicker: 'Activity & tax', title: 'Transaction history', body: [
    'Filter by type, period, network, asset or a search term. Times are shown in your local timezone. Fiat values prefer the figure returned by the MCP; otherwise they use the current CoinGecko/Binance price and are marked as estimates.',
    'Export CSV includes date, type, asset, amounts, fiat value, network, counterparty and hash. Demo exports are prefixed SAMPLE so they cannot be mixed up with a real wallet.',
  ]},
  'tax-summary': { kicker: 'Activity & tax', title: 'Tax summary', body: [
    'Inflows, outflows and swapped-out value per asset, for the filters currently applied — not a formal tax report. Swaps are usually treated as disposals in many jurisdictions. Always verify figures with your accountant. Not tax advice.',
  ]},
  rebalance: { kicker: '03 · Rebalance', title: 'What this tab shows', body: [
    'You set target weights (or pick a preset) and a drift band. The planner compares live allocation to those targets and, if any asset is outside the band, drafts swaps to bring the mix back.',
    'Every swap is a draft. In Demo you can only preview the request. In Live mode, sending it creates a swap request in the Tangem app — you still check the provider, fee and amount, then tap your card. This dashboard never signs or broadcasts a transaction.',
  ]},
  targets: { kicker: 'Rebalance', title: 'Target weights', body: [
    'These sliders are stored only in this browser. Scam-looking and unknown tokens are excluded from the plan so they cannot be used as a swap source or target. Targets must add up to 100% before drafts are produced.',
  ]},
  drift: { kicker: 'Rebalance', title: 'Drift', body: [
    'The bar is the current share of the wallet; the white tick is your target. Colour appears when an asset is outside the band you set. Allocation uses the same live prices as the ticker.',
  ]},
  'proposed-swaps': { kicker: 'Rebalance', title: 'Proposed swaps', body: [
    'Drafts only. The planner sells overweight assets into underweight ones, ignoring noise under 0.5% and skips under $1. Cross-chain routes are labelled so you can see when a swap would leave the current network.',
    'Nothing is executed here. Approval always happens on your Tangem card, in the Tangem app.',
  ]},
  guardian: { kicker: '04 · Guardian', title: 'What this tab shows', body: [
    'A read-only rules engine that watches the current balances and recent activity. It explains each finding in plain English and suggests a next step. It cannot move funds, revoke connections, or sign anything.',
    'Rules run locally in this app against the wallet snapshot (Tangem MCP in Live mode, or the sample wallet in Demo) and against live prices from CoinGecko / Binance.',
  ]},
  'guardian-status': { kicker: 'Guardian', title: 'Guardian status', body: [
    'A roll-up of the alerts below: Attention if any rule fired at high severity, Review for medium, All clear otherwise. Counts update as you toggle rules or as new activity arrives.',
  ]},
  rules: { kicker: 'Guardian', title: 'Rules', body: [
    'Large outflows, unsolicited token airdrops, scam-looking names, first-time recipients, unusual activity spikes, concentration and dust. Thresholds are saved in this browser. Turning a rule off hides its alerts and changes the health score, because high-severity alerts are one of the deductions.',
  ]},
  alerts: { kicker: 'Guardian', title: 'Alerts', body: [
    'Each card is one finding: what happened, why it matters, and what you can do next (for example hide a token in the Tangem app, or revoke a connected dApp). Guardian never acts for you.',
  ]},
  yield: { kicker: '05 · Yield finder', title: 'What this tab shows', body: [
    'Idle stablecoins and stakeable assets in the wallet, the best listed option for each, and an estimated yearly figure at that APY.',
    'In Demo mode the rates are labelled Example — they are not live. In Live mode, pools come from DeFiLlama’s public yield API for tokens actually in your wallet. Estimates are illustrative, not a forecast, and not financial advice.',
    'Native staking often happens inside the Tangem app. A DeFi deposit would be a swap or transfer you approve on your card. This dashboard cannot move funds on its own.',
  ]},
  'idle-capital': { kicker: 'Yield finder', title: 'Idle capital', body: ['The sum of verified stablecoin and stakeable positions over $50 that have a listed option. It is not a recommendation to deposit.'] },
  'potential-yearly': { kicker: 'Yield finder', title: 'Potential yearly', body: ['Idle value × the best listed APY for that asset. Rates change constantly. Treat this as an illustration, not a return you are owed.'] },
  'how-yield': { kicker: 'Yield finder', title: 'How yield works here', body: ['Native staking (SOL, POL, TRX, TON and similar) is typically done inside the Tangem app. DeFi options would need a swap or deposit that you approve on your card. The MCP can only request swaps and transfers — it cannot sign them.'] },
  'idle-assets': { kicker: 'Yield finder', title: 'Your idle assets', body: ['One row per holding that looks idle, with the highest-APY option currently listed for that token. Example rates are used in Demo; Live mode uses DeFiLlama.'] },
  'yield-options': { kicker: 'Yield finder', title: 'Options for your tokens', body: ['A wider list of pools matching tokens you already hold. Live mode filters DeFiLlama pools with large TVL and a modest APY cap so obvious outliers are dropped. Always do your own research.'] },
  agent: { kicker: '06 · AI agent', title: 'What this tab shows', body: [
    'An analyst that reads the same dashboard snapshot you see — balances, allocation, flags, recent activity (with shortened addresses), drift, Guardian alerts and yield ideas — and returns a structured report: health, risks, rebalance drafts and yield thoughts.',
    'If a DeepSeek or OpenRouter key is set in the server’s .env, the model is called for real. If not, a clearly labelled SAMPLE report is built locally from the same data. Auto-report runs on the local server only while this page is open.',
    'Drafts are still drafts. The agent cannot sign, send or approve anything. You review a draft and, in Live mode, send a request to the Tangem app, then tap your card.',
  ]},
  'deepseek-agent': { kicker: 'AI agent', title: 'DeepSeek agent', body: [
    'Scan now sends the current snapshot to the model (or to the local sample generator if no key is configured). The prompt asks for JSON: a health breakdown with every deduction, risks, up to a few rebalance drafts, and yield ideas.',
    'The server strips anything that looks like a secret before the request leaves your machine. No private keys or seed phrases exist in this app. Drafts from scam or unknown tokens, under $1, or over 50% of the wallet are dropped after the model replies.',
  ]},
  'auto-report': { kicker: 'AI agent', title: 'Auto-report', body: [
    'When this is on, the local server runs a scan on the interval you pick (15 minutes, 1 hour, 4 hours, or daily). It uses the latest snapshot this page sent — if you close the dashboard for a few minutes, the scheduled run is skipped so it does not analyse stale data.',
    'Optional browser notifications fire for medium or high urgency. This is still a local process; it is not a cloud always-on monitor.',
  ]},
  'report-history': { kicker: 'AI agent', title: 'Report history', body: [
    'Every scan is stored on this machine (the last 50). Click a row to open the full breakdown on the right: every health deduction, alerts, rebalance drafts, yield ideas, and the written summary. Reports are not uploaded anywhere.',
  ]},
  'agent-report': { kicker: 'AI agent', title: 'Agent report', body: [
    'The selected report. The headline is the model’s summary (rendered as formatted text). The gauge is the health score the model returned, with every deduction listed underneath. Rebalance rows are drafts you can preview or send to the Tangem app — you still approve on the card.',
    'A “Sample report” chip means the local generator wrote it (no API key). A “Demo wallet” chip means the input was the fictional sample wallet, even if a real model ran.',
  ]},
  'health-breakdown': { kicker: 'AI agent', title: 'Health breakdown', body: ['The model’s score and the list of factors it applied, on top of the same snapshot the dashboard uses. Compare it with the Wallet health tab if you want a second view — the tab score is the deterministic local checklist; this one is the analyst’s write-up.'] },
  'risk-warnings': { kicker: 'AI agent', title: 'Risk warnings', body: ['Plain-English alerts the model chose to raise, often echoing Guardian findings such as a scam-looking token or a large outflow to a new address. Read them, then act in the Tangem app if needed. The agent will not revoke connections for you.'] },
  'rebalance-opps': { kicker: 'AI agent', title: 'Rebalance opportunities', body: ['Draft swaps only. Review the size and route, then preview or send a request to the Tangem app. You approve on your card. The agent cannot execute a swap.'] },
  'yield-ideas': { kicker: 'AI agent', title: 'Yield ideas', body: ['Suggestions based on the yield options already listed in the Yield tab — example rates in Demo, DeFiLlama in Live. Not financial advice.'] },
  console: { kicker: 'MCP console', title: 'What this tab shows', body: [
    'A technician view of the Tangem MCP connection: status, every tool and its schema, a runner for read-only tools, and the role map (which tool feeds which tab). Use Import JSON if live sign-in is not available yet.',
    'Request-type tools (swap, transfer) are blocked here unless you go through the confirmed request flow, which still ends with approval on your card.',
  ]},
  'mcp-status': { kicker: 'MCP console', title: 'Tangem MCP connection', body: ['Connect uses OAuth (CIMD + PKCE) and opens a QR page you scan in the Tangem app. The dashboard only ever receives a short-lived access token, stored in your home directory, not in this project. Disconnect revokes the session from this app; you can also revoke it in Tangem → Settings → Connections.'] },
  'role-mapping': { kicker: 'MCP console', title: 'Role mapping', body: ['Each dashboard tab needs a Tangem tool (balances, activity, and so on). Mapping is auto-detected from tool names when possible, and can be pinned. Until a live session lists the real tools, these stay empty.'] },
  tools: { kicker: 'MCP console', title: 'Tools', body: ['The list returned by the connected MCP server. Click a tool to inspect its schema. Schemas are also written under logs/ on the machine running the server.'] },
  'run-tool': { kicker: 'MCP console', title: 'Run a tool', body: ['Read-only tools can be called from here. Anything that would create a swap or transfer request needs the explicit, confirmed request flow so you still approve it on your card.'] },
};

function md(src) {
  if (src == null || src === '') return '';
  let s = esc(String(src)).replace(/\r\n/g, '\n');
  s = s.replace(/```[a-zA-Z0-9]*\n?([\s\S]*?)```/g, (_, c) => `<pre class="md-pre"><code>${c}</code></pre>`);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/^### (.+)$/gm, '<h4>$1</h4>');
  s = s.replace(/^## (.+)$/gm, '<h3>$1</h3>');
  s = s.replace(/^# (.+)$/gm, '<h3>$1</h3>');
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*(?!\s)([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const listify = (block, ordered) => {
    const items = block.split('\n').map((l) => l.replace(ordered ? /^\d+\.\s+/ : /^[-*]\s+/, ''));
    const tag = ordered ? 'ol' : 'ul';
    return `<${tag}>${items.map((i) => `<li>${i}</li>`).join('')}</${tag}>`;
  };
  s = s.replace(/(?:^|\n)((?:- |\* ).+(?:\n(?:- |\* ).+)*)/g, (m, block) => '\n' + listify(block.trim(), false));
  s = s.replace(/(?:^|\n)((?:\d+\. ).+(?:\n(?:\d+\. ).+)*)/g, (m, block) => '\n' + listify(block.trim(), true));
  return s.split(/\n{2,}/).map((p) => {
    const t = p.trim();
    if (!t) return '';
    if (/^<(h3|h4|ul|ol|pre)/.test(t)) return t;
    return `<p>${t.replace(/\n/g, '<br>')}</p>`;
  }).join('');
}

function infoBody(entry) {
  const parts = (entry.body || []).map((para) => `<p>${esc(para)}</p>`).join('');
  return `<div class="info-kicker" id="infoPopKicker">${esc(entry.kicker || 'About')}</div><div class="info-pop-h"><h3 id="infoPopTitle">${esc(entry.title)}</h3><button type="button" class="x" data-info-close aria-label="Close">×</button></div><div class="info-body">${parts}</div>`;
}
function closeInfo() {
  const pop = $('#infoPop'); if (!pop || pop.hidden) return;
  pop.hidden = true; pop.innerHTML = '';
  $$('.info-btn[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}
function openInfo(btn) {
  const id = btn.dataset.info, entry = INFO[id];
  const pop = $('#infoPop'); if (!pop || !entry) return;
  if (!pop.hidden && pop.dataset.info === id) { closeInfo(); return; }
  closeInfo();
  pop.dataset.info = id;
  pop.innerHTML = infoBody(entry);
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect();
  const w = pop.offsetWidth || 400, h = pop.offsetHeight || 240, pad = 12;
  let left = r.left; if (left + w > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - w - pad);
  let top = r.bottom + 8; if (top + h > window.innerHeight - pad) top = Math.max(pad, r.top - h - 8);
  pop.style.left = `${Math.max(pad, left)}px`;
  pop.style.top = `${top}px`;
  const x = $('[data-info-close]', pop); if (x) x.focus();
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('.info-btn');
  if (btn) { e.preventDefault(); e.stopPropagation(); openInfo(btn); return; }
  if (e.target.closest?.('[data-info-close]')) { closeInfo(); return; }
  if (!$('#infoPop')?.hidden && !e.target.closest?.('#infoPop')) closeInfo();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#infoPop')?.hidden) { closeInfo(); e.stopPropagation(); } });

async function refreshPrices() {
  if (!S.snap?.assets?.length) return;
  const syms = priceSyms();
  const pr = await api(`/api/prices?symbols=${syms.join(',')}`).catch(() => null);
  if (!pr) return;
  S.prices = pr.prices || {};
  S.priceSource = pr.source;
  S.pricesAt = pr.at ? Date.parse(pr.at) : Date.now();
  enrich();
  const main = $('#main');
  const y = main ? main.scrollTop : 0;
  const ae = document.activeElement;
  const typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
  const modalOn = $('#modalBg')?.classList.contains('show');
  if (typing || modalOn) { renderShell(); paintPriceAge(); return; }
  const openId = !$('#infoPop')?.hidden ? $('#infoPop')?.dataset.info : null;
  renderAll();
  if (main) main.scrollTop = y;
  paintPriceAge();
  if (openId) { const b = $(`.info-btn[data-info="${openId}"]`); if (b) openInfo(b); }
}



// ── TAB 1: HEALTH ────────────────────────────────────────────────────────────
function renderHealth() {
  const el = $('#tab-health');
  if (!S.assets.length) { el.innerHTML = emptyState(); return; }
  const h = S.health, flags = S.assets.filter((a) => a.flags.length);
  const sym = S.bySymbol.slice(0, 7); const other = S.bySymbol.slice(7).reduce((s, g) => s + g.value, 0); if (other) sym.push({ key: 'Other', value: other });
  const hc = h.score >= 80 ? 'var(--green)' : h.score >= 60 ? 'var(--amber)' : 'var(--red)';
  el.innerHTML = `
  ${tabIntro('health', 'Wallet health', 'Balances, allocation and a 0–100 score. Demo uses a sample wallet; prices still come from the market feed.')}
  <div class="grid g-health">
    ${panel({ cls: 'core', dot: 'g', title: 'Wallet value', info: 'wallet-value', sub: `${esc(S.snap.wallet?.name)} · ${S.assets.length} token${S.assets.length === 1 ? '' : 's'} · ${S.byChain.length} network${S.byChain.length === 1 ? '' : 's'}`, right: sampleChip(), body: `
      <div class="hero-v">${usd(S.total, 2)}</div>
      <div class="hero-row">
        <span class="pill"><small>24h</small><span class="${cls(S.ch24)}">${pct(S.ch24)} · ${S.ch24usd >= 0 ? '+' : ''}${usd(S.ch24usd, 0)}</span></span>
        <span class="pill"><small>7d</small><span class="${cls(S.ch7)}">${pct(S.ch7)} · ${S.ch7usd >= 0 ? '+' : ''}${usd(S.ch7usd, 0)}</span></span>
      </div>
      <div class="ring-wrap">${ring(h.score, hc, 104, 'health')}
        <div style="flex:1;min-width:0"><div class="m-l" style="margin-bottom:6px">Score breakdown</div>${h.why.length ? h.why.map((w) => `<div class="note" style="font-family:var(--mono);font-size:10px">${esc(w)}</div>`).join('') : '<div class="note up">No issues found 🎉</div>'}</div></div>
      <div class="mini-grid" style="margin-top:12px">
        <div class="mini"><div class="m-l">Stablecoins</div><div class="m-v cyan">${h.stable.toFixed(1)}%</div></div>
        <div class="mini"><div class="m-l">Largest</div><div class="m-v gold">${esc(S.bySymbol[0]?.key)} ${(S.bySymbol[0]?.value / S.total * 100).toFixed(0)}%</div></div>
        <div class="mini"><div class="m-l">Flags</div><div class="m-v ${flags.length ? 'down' : 'up'}">${flags.length}</div></div>
      </div>` })}
    ${panel({ cls: 'gold', dot: 'g', title: 'Allocation · token', info: 'allocation-token', sub: 'share of wallet value', body: `<div class="ring-wrap">${donut(sym, 168)}<div class="ring-legend">${sym.map((g, i) => `<div class="lg"><i style="background:${COLORS[i % COLORS.length]}"></i><span class="n">${esc(g.key)}</span><span>${usd(g.value, 0)}</span><span class="p">${(g.value / S.total * 100).toFixed(1)}%</span></div>`).join('')}</div></div>` })}
    ${panel({ cls: 'cyan', dot: 'c', title: 'Allocation · network', info: 'allocation-network', sub: 'where your value lives', body: S.byChain.map((g) => `<div class="bar-row"><span>${esc(g.key)}</span><div class="bar"><span style="width:${(g.value / S.byChain[0].value * 100).toFixed(1)}%"></span></div><span style="text-align:right">${(g.value / S.total * 100).toFixed(1)}%</span></div>`).join('') + `<div class="note" style="margin-top:10px">${S.snap.addresses?.length || 0} addresses across ${S.byChain.length} networks with value.</div>` })}
  </div>
  <div class="grid g-21">
    ${panel({ title: 'Holdings', info: 'holdings', sub: `prices: ${esc(S.priceSource)}`, right: `<span class="chip">${S.assets.length} assets</span>`, body: `<div class="tbl-wrap"><table><thead><tr><th>Token</th><th>Network</th><th class="r">Amount</th><th class="r">Price</th><th class="r">Value</th><th class="r">24h</th><th class="r">7d</th><th class="r">Weight</th><th>Status</th><th></th></tr></thead><tbody>
      ${S.assets.map((a, i) => { const f = a.flags[0]; return `<tr class="${f?.k === 'scam' ? 'flag-scam' : ''}"><td><div class="tok">${tokIc(a, i)}<div><b>${esc(a.symbol)}</b><small>${esc(a.name)}</small></div></div></td><td>${esc(a.chain)}</td><td class="r">${amt(a.amount)}</td><td class="r">${a.priceUsd ? usd(a.priceUsd) : '—'}</td><td class="r" style="color:var(--fg)">${usd(a.valueUsd)}</td><td class="r ${cls(a.ch24)}">${pct(a.ch24)}</td><td class="r ${cls(a.ch7)}">${pct(a.ch7)}</td><td class="r">${a.weight.toFixed(1)}%</td><td>${f ? `<span class="chip ${f.k === 'scam' ? 'red' : f.k === 'unknown' ? 'amber' : 'purple'}">${f.k}</span>` : '<span class="chip green">ok</span>'}</td><td>${a.valueUsd >= 1 && a.verified !== false && S.mode === 'live' ? `<button type="button" class="btn sm" data-send="${i}">Send</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>` })}
    <div class="grid">
    ${panel({ cls: flags.some((a) => a.flags[0].k === 'scam') ? 'red' : 'green', dot: flags.length ? 'bad' : 'ok', title: 'Token flags', info: 'token-flags', sub: 'dust · unknown · scam-looking', right: `<span class="chip">${flags.length}</span>`, body: flags.length ? flags.map((a) => { const f = a.flags[0]; return `<div class="flag ${f.k}"><div class="ic">${f.k === 'scam' ? '!' : f.k === 'unknown' ? '?' : '·'}</div><div><h4>${esc(a.symbol)} <span class="muted" style="font-weight:500">· ${esc(a.chain)}</span> <span class="chip ${f.k === 'scam' ? 'red' : f.k === 'unknown' ? 'amber' : 'purple'}">${f.k}</span></h4><p>${esc(a.name !== a.symbol ? `"${a.name}" — ` : '')}${esc(f.why)}</p></div></div>`; }).join('') : '<div class="flag ok"><div class="ic">✓</div><div><h4>All clean</h4><p>No dust, unknown or scam-looking tokens.</p></div></div>' })}
    ${S.snap.pay ? panel({ cls: 'purple', dot: '', title: 'Tangem Pay', info: 'tangem-pay', sub: 'card balance (read-only)', body: `<div class="big-num purple">${usd(S.snap.pay.balanceUsd)}</div>${(S.snap.pay.transactions || []).slice(0, 3).map((t) => `<div class="kv"><label>${fmtTime(t.time)}</label><span>${esc(t.merchant || t.asset || '')} <b class="${cls(t.amountUsd)}">${usd(t.amountUsd)}</b></span></div>`).join('')}<div class="note">The MCP can read your Tangem Pay balance; it can never see card number, CVV or PIN.</div>` }) : ''}
    </div>
  </div>`;
  $$('[data-send]', el).forEach((b) => (b.onclick = () => requestSend(S.assets[Number(b.dataset.send)])));
}

// ── TAB 2: ACTIVITY & TAX ───────────────────────────────────────────────────
function explorerLinkLabel(url, fallback) {
  if (!url) return fallback || 'block explorer';
  const u = String(url);
  if (/etherscan\.io/i.test(u)) return 'Etherscan';
  if (/mempool\.space/i.test(u)) return 'mempool.space';
  if (/solscan\.io/i.test(u)) return 'Solscan';
  if (/polygonscan/i.test(u)) return 'Polygonscan';
  if (/arbiscan/i.test(u)) return 'Arbiscan';
  if (/basescan/i.test(u)) return 'Basescan';
  if (/bscscan/i.test(u)) return 'BscScan';
  if (/snowtrace/i.test(u)) return 'Snowtrace';
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return fallback || 'explorer'; }
}
function isFinishedStatus(s) { return /^(finished|completed|done)$/i.test(String(s || '')); }
function txValue(t) { if (t.valueUsd !== undefined && t.valueUsd !== null) return { v: t.valueUsd, est: false }; const p = S.prices[t.asset]?.price; return p && t.amount ? { v: t.amount * p, est: true } : { v: undefined, est: false }; }
function networkFeeUsd(t) {
  if (t.feeUsd != null && isFinite(t.feeUsd)) return +t.feeUsd;
  if (!t.fee) return 0;
  const chain0 = String(t.fromChain || t.chain || '').split('→')[0].trim();
  const native = { Ethereum: 'ETH', Bitcoin: 'BTC', Solana: 'SOL', Tron: 'TRX', Arbitrum: 'ETH', Polygon: 'POL', 'BNB Chain': 'BNB', 'BNB Smart Chain': 'BNB', Optimism: 'ETH', Base: 'ETH', Avalanche: 'AVAX' }[chain0] || t.feeAsset || t.asset;
  const p = S.prices[native]?.price ?? S.prices[t.asset]?.price;
  return p ? t.fee * p : 0;
}
function spreadUsd(t) { return t.spreadUsd != null && isFinite(t.spreadUsd) ? +t.spreadUsd : 0; }
function feeUsd(t) { return networkFeeUsd(t) + spreadUsd(t); }
function usdFine(v) {
  if (v == null || !isFinite(v) || v === 0) return usd(v, 2);
  return usd(v, Math.abs(v) < 0.01 ? 4 : 2);
}
function feeCell(t) {
  const gas = networkFeeUsd(t);
  const spr = spreadUsd(t);
  const tot = gas + spr;
  if (!tot && !t.fee) return '—';
  const bits = [];
  if (gas) bits.push(`gas ${usdFine(gas)}`);
  if (spr) bits.push(`est. spread ${usdFine(spr)}`);
  return `${usdFine(tot)}${bits.length ? `<br><small class="muted" title="${esc(t.feeNote || 'Estimated provider spread is not a billed fee.')}">${bits.join(' · ')}</small>` : ''}`;
}
const STAT_IC = {
  in: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M8 3v10M4.5 9.5 8 13l3.5-3.5"/></svg>',
  out: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M8 13V3M4.5 6.5 8 3l3.5 3.5"/></svg>',
  swap: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M3 5h8M11 5 9 3M11 5 9 7M13 11H5M5 11l2-2M5 11l2 2"/></svg>',
  fee: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M8 2.5v11M5.5 5.2c0-1.2 1.1-2 2.5-2s2.5.8 2.5 2-1 1.7-2.5 2.2-2.5 1-2.5 2.2 1.1 2 2.5 2 2.5-.8 2.5-2"/></svg>',
};

function filteredActivity() {
  const f = S.actFilter, now = Date.now(), days = { '7d': 7, '30d': 30, '90d': 90 }[f.range];
  return mergedActivity().filter((t) => (f.type === 'all' || t.type === f.type) && (f.chain === 'all' || t.chain === f.chain) && (f.asset === 'all' || t.asset === f.asset || t.toAsset === f.asset) && (!days || now - new Date(t.time) < days * 864e5) && (!f.q || JSON.stringify(t).toLowerCase().includes(f.q.toLowerCase())));
}
function renderActivity() {
  const el = $('#tab-activity'); const all = mergedActivity();
  const localReqs = loadLocalRequests();
  if (!S.snap && !localReqs.length) { el.innerHTML = emptyState(); return; }
  const activityHint = (S.mode === 'live' && (S.snap.roles?.activity === 'express__exchange_history' || !all.length))
    ? 'Tangem MCP exposes swap history only — ordinary sends and receives are not listed.'
    : null;
  const rows = filteredActivity(); const f = S.actFilter;
  const chains = [...new Set(all.map((t) => t.chain))], assets = [...new Set(all.flatMap((t) => [t.asset, t.toAsset]).filter(Boolean))];
  const sum = (type) => rows.filter((t) => t.type === type).reduce((s, t) => s + (txValue(t).v || 0), 0);
  const byAsset = {}; for (const t of rows) { const v = txValue(t).v || 0; const k = t.asset; byAsset[k] = byAsset[k] || { in: 0, out: 0, swapOut: 0, fees: 0, n: 0 }; byAsset[k].n++; byAsset[k].fees += feeUsd(t); if (t.type === 'receive') byAsset[k].in += v; else if (t.type === 'send') byAsset[k].out += v; else if (t.type === 'swap') byAsset[k].swapOut += v; }
  const anyEst = rows.some((t) => txValue(t).est);
  el.innerHTML = `
  ${tabIntro('activity', 'Activity & tax', activityHint || 'Sends, receives and swaps with fiat values. Export a CSV when you are ready — this is not tax advice.')}
  <div class="grid g-3 stat-row" style="grid-template-columns:repeat(4,1fr)">
    ${[
      { k: 'in', l: 'Received', v: usd(sum('receive'), 0), n: 'fiat value at time of tx' },
      { k: 'out', l: 'Sent', v: usd(sum('send'), 0), n: 'fiat value at time of tx' },
      { k: 'swap', l: 'Swapped', v: usd(sum('swap'), 0), n: `${rows.filter((t) => t.type === 'swap').length} swaps · ${chains.length} networks` },
      { k: 'fee', l: 'Fees', v: usd(rows.reduce((s, t) => s + feeUsd(t), 0), 2), n: (() => { const g = rows.reduce((s, t) => s + networkFeeUsd(t), 0); const spr = rows.reduce((s, t) => s + spreadUsd(t), 0); return `Network gas ${usdFine(g)} · Est. provider spread ${usdFine(spr)}`; })() },
    ].map((c) => `<div class="stat-card ${c.k}"><div class="stat-ic">${STAT_IC[c.k]}</div><div class="stat-body"><div class="m-l">${c.l}</div><div class="big-num">${c.v}</div><div class="note">${c.n}</div></div></div>`).join('')}
  </div>
  ${localReqs.length ? panel({ cls: 'cyan', dot: 'c', title: 'Requests', sub: 'created from this dashboard · kept on this computer', body: `<div class="tbl-wrap"><table><thead><tr><th>When</th><th>Type</th><th>Route</th><th>Status</th><th>Transaction</th></tr></thead><tbody>${localReqs.map((r) => {
    const route = r.kind === 'send' ? `${r.fromSymbol || r.asset || ''} →` : `${r.fromSymbol || '?'} → ${r.toSymbol || '?'}`;
    const href = r.explorerUrl;
    const hash = r.txHash || r.payoutHash || r.payinHash;
    const hashCell = href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(String(hash ? hash.slice(0, 10) + '…' : 'View'))}</a>` : (hash ? `<code>${esc(String(hash).slice(0, 10))}…</code>` : '—');
    const chip = r.phase === 'done' ? 'green' : r.phase === 'error' ? 'red' : 'gold';
    return `<tr><td>${fmtTime(r.completedAt || r.createdAt || r.updatedAt)}</td><td><span class="chip ${r.kind === 'send' ? 'red' : 'cyan'}">${esc(r.kind || 'swap')}</span></td><td>${esc(route)} <small class="muted">${amt(r.fromAmount ?? r.amount)}${r.toAmount ? ` → ${amt(r.toAmount)}` : ''}</small></td><td><span class="chip ${chip}">${esc(r.label || r.status || r.phase || '')}</span></td><td>${hashCell}</td></tr>`;
  }).join('')}</tbody></table></div>` }) : ''}
  <div class="grid g-21">
  ${panel({ cls: 'gold', dot: 'g', title: 'Transaction history', info: 'tx-history', sub: 'sends · receives · swaps with fiat values', right: `${sampleChip()}<button class="btn sm gold" id="csvBtn">⇩ Export CSV</button>`, body: `
    <div class="tools">
      ${['all', 'receive', 'send', 'swap'].map((t) => `<button class="fchip ${f.type === t ? 'on' : ''}" data-ftype="${t}">${t}</button>`).join('')}
      <span style="width:8px"></span>
      ${['7d', '30d', '90d', 'all'].map((t) => `<button class="fchip ${f.range === t ? 'on' : ''}" data-frange="${t}">${t}</button>`).join('')}
      <select id="fChain"><option value="all">All networks</option>${chains.map((c) => `<option ${f.chain === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="fAsset"><option value="all">All assets</option>${assets.map((c) => `<option ${f.asset === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <input class="txt" id="fQ" placeholder="Search address / hash…" value="${esc(f.q)}" style="flex:1;min-width:140px">
    </div>
    <div class="tbl-wrap"><table><thead><tr><th>Time (local)</th><th>Type</th><th>Asset</th><th class="r">Amount</th><th class="r">Fiat value</th><th class="r">Fees</th><th>Network</th><th>Counterparty / route</th><th>Status</th></tr></thead><tbody>
    ${rows.length ? rows.map((t) => { const tv = txValue(t); const tc = { receive: 'green', send: 'red', swap: 'cyan' }[t.type] || ''; const finished = isFinishedStatus(t.status); const failed = /^(failed|tx-failed|expired|refunded)$/i.test(String(t.status || '')); const statusLabel = finished ? 'FINISHED' : String(t.status || '').toUpperCase(); const tick = '<svg class="chip-tick" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.3l3.1 3.2 6.5-7"/></svg>'; const route = t.type === 'swap'
      ? (t.provider
        ? (t.externalTxUrl ? `via <a href="${esc(t.externalTxUrl)}" target="_blank" rel="noopener noreferrer">${esc(t.provider)}</a>` : `via ${esc(t.provider)}`)
        : 'swap')
      : esc(t.counterparty || '—');
    const explorers = [];
    if (t.payinExplorerUrl) explorers.push(`<a href="${esc(t.payinExplorerUrl)}" target="_blank" rel="noopener noreferrer">${esc(explorerLinkLabel(t.payinExplorerUrl, 'Deposit'))}</a>`);
    if (t.payoutExplorerUrl) explorers.push(`<a href="${esc(t.payoutExplorerUrl)}" target="_blank" rel="noopener noreferrer">${esc(explorerLinkLabel(t.payoutExplorerUrl, 'Payout'))}</a>`);
    if (!explorers.length && t.explorerUrl) explorers.push(`<a href="${esc(t.explorerUrl)}" target="_blank" rel="noopener noreferrer">${esc(explorerLinkLabel(t.explorerUrl, 'View tx'))}</a>`);
    return `<tr><td>${fmtTime(t.time)}<br><small class="muted">${ago(t.time)}</small></td><td><span class="chip ${tc}">${t.type === 'receive' ? '↓ ' : t.type === 'send' ? '↑ ' : t.type === 'swap' ? '⇄ ' : ''}${t.type}</span></td><td><b style="color:var(--fg)">${esc(t.asset)}</b>${t.toAsset ? ` → <b style="color:var(--fg)">${esc(t.toAsset)}</b>` : ''}</td><td class="r">${t.type === 'send' ? '−' : t.type === 'receive' ? '+' : ''}${amt(t.amount)}${t.toAmount != null ? `<br><small class="muted">→ ${amt(t.toAmount)}</small>` : ''}</td><td class="r" style="color:var(--fg)">${tv.v === undefined ? '—' : (tv.est ? '≈ ' : '') + usd(tv.v)}</td><td class="r">${feeCell(t)}</td><td>${esc(t.chain)}</td><td>${route}${t.note ? `<br><small class="amber">${esc(t.note)}</small>` : ''}</td><td><span class="chip ${finished ? 'green chip-done' : failed ? 'red' : ''}">${finished ? tick : ''}${esc(statusLabel)}</span>${explorers.length ? `<br><small class="tx-links">${explorers.join(' · ')}</small>` : (t.hash ? `<br><small class="muted">${esc(String(t.hash).slice(0, 10))}…</small>` : '')}</td></tr>`; }).join('') : `<tr><td colspan="9">${!all.length && activityHint ? `<div class="empty"><b>No swap history</b>${activityHint}</div>` : '<div class="empty">No transactions match these filters</div>'}</td></tr>`}
    </tbody></table></div>
    ${anyEst ? '<div class="note" style="margin-top:8px">≈ = MCP did not return a historical fiat value; estimated at today\'s price. Check before filing.</div>' : ''}` })}
  ${panel({ cls: 'purple', dot: '', title: 'Tax summary', info: 'tax-summary', sub: 'by asset · filtered period', body: `<div class="tbl-wrap"><table><thead><tr><th>Asset</th><th class="r">In</th><th class="r">Out</th><th class="r">Swapped out</th><th class="r">Fees</th><th class="r">Txs</th></tr></thead><tbody>${Object.entries(byAsset).sort((a, b) => (b[1].in + b[1].out + b[1].swapOut) - (a[1].in + a[1].out + a[1].swapOut)).map(([k, v]) => `<tr><td><b style="color:var(--fg)">${esc(k)}</b></td><td class="r up">${usd(v.in, 0)}</td><td class="r down">${usd(v.out, 0)}</td><td class="r cyan">${usd(v.swapOut, 0)}</td><td class="r">${usd(v.fees, 2)}</td><td class="r">${v.n}</td></tr>`).join('') || `<tr><td colspan="6"><div class="empty"><b>No tax lots in this view</b>Same limitation as the history table — only Express swap history is available.</div></td></tr>`}</tbody></table></div>
    <div class="note" style="margin-top:10px">Swaps usually count as disposals for capital-gains purposes. Fees are network gas from the on-chain receipt plus an estimated provider spread (send value − receive value − gas), labelled as an estimate — not a billed fee. The CSV includes those fee columns with explorer hashes — ready for Koinly / CoinTracker or your accountant. <b>Not tax advice.</b></div>` })}
  </div>`;
  $$('[data-ftype]', el).forEach((b) => (b.onclick = () => { S.actFilter.type = b.dataset.ftype; renderActivity(); }));
  $$('[data-frange]', el).forEach((b) => (b.onclick = () => { S.actFilter.range = b.dataset.frange; renderActivity(); }));
  $('#fChain', el).onchange = (e) => { S.actFilter.chain = e.target.value; renderActivity(); };
  $('#fAsset', el).onchange = (e) => { S.actFilter.asset = e.target.value; renderActivity(); };
  $('#fQ', el).onchange = (e) => { S.actFilter.q = e.target.value; renderActivity(); };
  $('#csvBtn', el).onclick = exportCsv;
}
function exportCsv() {
  const rows = filteredActivity();
  const head = ['date_utc', 'type', 'asset', 'amount', 'to_asset', 'to_amount', 'fiat_value_usd', 'fiat_estimated', 'network', 'provider', 'counterparty', 'network_fee_eth', 'network_fee_usd', 'spread_usd', 'fees_total_usd', 'fee_note', 'status', 'payin_hash', 'payout_hash', 'payin_url', 'payout_url', 'provider_url', 'hash', 'source'];
  const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [head.join(',')].concat(rows.map((t) => { const tv = txValue(t); return [t.time, t.type, t.asset, t.amount, t.toAsset, t.toAmount, tv.v != null ? Number(tv.v).toFixed(2) : '', tv.est ? 'yes' : 'no', t.chain, t.provider || '', t.type === 'swap' ? (t.provider || t.counterparty || '') : (t.counterparty || ''), t.fee ?? '', networkFeeUsd(t) ? networkFeeUsd(t).toFixed(2) : '', spreadUsd(t) ? spreadUsd(t).toFixed(2) : '', feeUsd(t) ? feeUsd(t).toFixed(2) : '', t.feeNote || '', isFinishedStatus(t.status) ? 'FINISHED' : t.status, t.payinHash || '', t.payoutHash || t.hash || '', t.payinExplorerUrl || '', t.payoutExplorerUrl || t.explorerUrl || '', t.externalTxUrl || '', t.hash, S.snap.sample ? 'SAMPLE' : S.mode].map(q).join(','); }));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `tangem-activity-${S.snap.sample ? 'SAMPLE-' : ''}${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  toast(`Exported ${rows.length} transactions`);
}

// ── TAB 3: REBALANCE ────────────────────────────────────────────────────────
const MIN_SWAP_USD = 1;
const DEFAULT_PRESET = 'ETH / BTC / USDC';
const PRESETS = {
  'ETH / BTC / USDC': { ETH: 40, BTC: 40, USDC: 20 },
  'Balanced 50/30/20': { BTC: 50, ETH: 30, USDC: 20 },
  'BTC heavy': { BTC: 70, ETH: 15, USDC: 15 },
  'Defensive': { BTC: 30, ETH: 20, USDC: 50 },
  'Current (hold)': null,
};
// Native coins use contract "0". USDC is Circle's official Ethereum contract, confirmed
// exchange-available via express__assets on this wallet's session.
const EXPRESS_ASSETS = {
  ETH: { network: 'ethereum', contractAddress: '0', chain: 'Ethereum', decimals: 18 },
  BTC: { network: 'bitcoin', contractAddress: '0', chain: 'Bitcoin', decimals: 8 },
  USDC: { network: 'ethereum', contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', chain: 'Ethereum', decimals: 6 },
};
function priceSyms() {
  return [...new Set([
    ...(S.snap?.assets || []).map((a) => a.symbol),
    ...Object.keys(PRESETS[DEFAULT_PRESET]),
    ...Object.keys(S.targets || {}),
  ].filter(Boolean))];
}
function eligible() { return S.bySymbol.filter((g) => g.items.some((a) => !a.flags.some((f) => f.k === 'scam' || f.k === 'unknown')) && g.value >= 1); }
function looksLikeAutoSingleTarget(t, held) {
  if (!t || !Object.keys(t).length || !held.length) return true;
  const keys = Object.keys(t).filter((k) => (t[k] || 0) > 0);
  return keys.length === 1 && held.includes(keys[0]) && Math.abs((t[keys[0]] || 0) - 100) < 1;
}
function ensureTargets() {
  const held = eligible().map((g) => g.key);
  if (localStorage.getItem('twc.targetSchema') !== '2' && looksLikeAutoSingleTarget(S.targets, held)) {
    S.targets = { ...PRESETS[DEFAULT_PRESET] };
    localStorage.setItem('twc.targetSchema', '2');
    saveSettings();
  }
  if (!S.targets || !Object.keys(S.targets).length) {
    S.targets = { ...PRESETS[DEFAULT_PRESET] };
    saveSettings();
  }
}
function assetRef(sym, chain) {
  if (EXPRESS_ASSETS[sym]) return EXPRESS_ASSETS[sym];
  const net = String(chain || '').toLowerCase().replace(/\s+/g, '-');
  return { network: net === 'bnb-chain' ? 'bsc' : net, contractAddress: '0', chain: chain || 'Ethereum' };
}
function pairKey(a) { return `${String(a?.network || '').toLowerCase()}|${String(a?.contractAddress || '0').toLowerCase()}`; }
function hasExpressRoute(from, to) {
  if (S.mode !== 'live') return true;
  const pairs = S.expressPairs;
  if (!pairs) return true;
  const f = assetRef(from.symbol, from.chain), t = assetRef(to.symbol, to.chain);
  return pairs.some((p) => pairKey(p.from) === pairKey(f) && pairKey(p.to) === pairKey(t));
}
async function loadExpressPairs() {
  if (S.mode !== 'live' || S.mcp?.status !== 'connected') { S.expressPairs = null; return; }
  const from = eligible().map((g) => assetRef(g.key, g.items[0]?.chain)).filter((x, i, arr) => arr.findIndex((y) => pairKey(y) === pairKey(x)) === i);
  const to = [...new Set([...Object.keys(S.targets || {}), ...Object.keys(PRESETS[DEFAULT_PRESET])])].map((s) => EXPRESS_ASSETS[s]).filter(Boolean);
  if (!from.length || !to.length) { S.expressPairs = []; return; }
  try {
    const r = await api('/api/live/call', { method: 'POST', body: { name: 'express__pairs', args: { from: from.map(({ network, contractAddress }) => ({ network, contractAddress })), to: to.map(({ network, contractAddress }) => ({ network, contractAddress })) } } });
    S.expressPairs = r.parsed?.pairs || [];
  } catch { /* keep previous cache; drafts still show with a route check once data arrives */ }
}
function activePresetName() {
  const t = S.targets || {};
  for (const [name, pr] of Object.entries(PRESETS)) {
    if (!pr) continue;
    const keys = new Set([...Object.keys(pr), ...Object.keys(t).filter((k) => (t[k] || 0) > 0)]);
    if ([...keys].every((k) => Math.abs((t[k] || 0) - (pr[k] || 0)) < 0.6)) return name;
  }
  return null;
}
function plan() {
  ensureTargets();
  const groups = eligible();
  const total = S.total || groups.reduce((s, g) => s + g.value, 0);
  const keys = new Set([...Object.keys(S.targets || {}), ...groups.map((g) => g.key)]);
  const rows = [...keys].map((k) => {
    const g = groups.find((x) => x.key === k);
    const cur = total && g ? g.value / total * 100 : 0;
    const tgt = S.targets[k] || 0;
    return { k, cur, tgt, drift: cur - tgt, value: g?.value || 0, g };
  }).sort((a, b) => b.tgt - a.tgt || b.value - a.value);
  const sumT = rows.reduce((s, r) => s + r.tgt, 0);
  const triggered = rows.some((r) => Math.abs(r.drift) > S.band);
  const minUsd = MIN_SWAP_USD;
  const over = triggered ? rows.filter((r) => r.drift > 0.5 && r.g).map((r) => ({ ...r, usd: (r.drift / 100) * total })).sort((a, b) => b.usd - a.usd) : [];
  const under = triggered ? rows.filter((r) => r.drift < -0.5).map((r) => ({ ...r, usd: (-r.drift / 100) * total })).sort((a, b) => b.usd - a.usd) : [];
  const swaps = [], skipped = [];
  for (const o of over) for (const u of under) {
    if (o.usd < minUsd) break; if (u.usd < minUsd) continue;
    const v = Math.min(o.usd, u.usd);
    const from = o.g.items.filter((a) => a.verified !== false).sort((a, b) => b.valueUsd - a.valueUsd)[0];
    if (!from?.priceUsd) continue;
    const dest = EXPRESS_ASSETS[u.k];
    const toSame = u.g?.items.find((a) => a.chain === from.chain && a.verified !== false);
    const to = toSame || u.g?.items.filter((a) => a.verified !== false).sort((a, b) => b.valueUsd - a.valueUsd)[0] || { symbol: u.k, chain: dest?.chain || from.chain, priceUsd: S.prices[u.k]?.price };
    if (!hasExpressRoute(from, to)) { skipped.push({ from: from.symbol, to: to.symbol }); continue; }
    o.usd -= v; u.usd -= v;
    const toPx = to.priceUsd || S.prices[to.symbol]?.price;
    swaps.push({ from, to, usd: v, fromAmount: v / from.priceUsd, toAmount: toPx ? v / toPx : undefined, cross: from.chain !== to.chain });
  }
  return { rows, sumT, swaps, skipped, total, minUsd };
}
function renderRebalance() {
  const el = $('#tab-rebalance'); if (!S.assets.length) { el.innerHTML = emptyState(); return; }
  const p = plan(); const ok = Math.abs(p.sumT - 100) < 0.5; const live = S.mode === 'live';
  const active = activePresetName();
  el.innerHTML = `
  ${tabIntro('rebalance', 'Rebalance', 'Set a target mix, compare it with the live wallet, and review draft swaps. Nothing is sent until you approve it on your Tangem card.')}
  <div class="grid g-12">
    ${panel({ cls: 'gold', dot: 'g', title: 'Target mix', info: 'targets', sub: 'pick a preset or drag the sliders', right: sampleChip(), body: `<div class="tools" role="listbox" aria-label="Target presets">${Object.keys(PRESETS).map((n) => `<button type="button" class="fchip ${active === n ? 'on' : ''}" data-preset="${esc(n)}" aria-selected="${active === n ? 'true' : 'false'}">${esc(n)}</button>`).join('')}</div>
      ${p.rows.map((r) => `<div class="tgt-row"><b style="color:var(--fg)">${esc(r.k)}</b><input type="range" min="0" max="100" step="1" value="${r.tgt}" data-tgt="${esc(r.k)}" aria-label="${esc(r.k)} target"><input class="num" type="number" min="0" max="100" step="0.5" value="${+r.tgt.toFixed(1)}" data-tgtn="${esc(r.k)}" aria-label="${esc(r.k)} target percent"><span class="muted" style="text-align:right">now ${r.cur.toFixed(1)}%</span></div>`).join('')}
      <div class="sum-bar" style="background:${ok ? 'rgba(61,255,156,.07)' : 'rgba(255,93,108,.08)'};border:1px solid ${ok ? 'rgba(61,255,156,.3)' : 'rgba(255,93,108,.35)'}"><span class="${ok ? 'up' : 'down'}">Targets total ${p.sumT.toFixed(1)}%</span><span class="spacer"></span>${ok ? '✓ ready' : 'must equal 100%'}</div>
      <div class="kv" style="margin-top:12px"><label>Rebalance band</label><span><input class="num" type="number" id="band" value="${S.band}" min="0" max="50" step="0.5"> % drift before drafting</span></div>
      <div class="note" style="margin-top:6px">Unheld assets (for example USDC) stay in the target so drift is visible. Drafts use Tangem Express routes only. Minimum draft size ${usd(p.minUsd, 0)}.</div>` })}
    <div class="grid">
    ${panel({ cls: 'cyan', dot: 'c', title: 'Drift', info: 'drift', sub: 'current vs target (white tick)', body: p.rows.map((r) => `<div class="bar-row" style="grid-template-columns:70px 1fr 120px"><span>${esc(r.k)}</span><div class="bar"><span style="width:${Math.min(100, r.cur)}%;${Math.abs(r.drift) > S.band ? (r.drift > 0 ? 'background:linear-gradient(90deg,var(--gold),var(--amber))' : 'background:linear-gradient(90deg,#4a8cff,var(--cyan))') : ''}"></span><i class="tgt" style="left:${Math.min(99.5, r.tgt)}%"></i></div><span style="text-align:right">${r.cur.toFixed(1)} → ${r.tgt.toFixed(1)}% <b class="${Math.abs(r.drift) > S.band ? (r.drift > 0 ? 'amber' : 'cyan') : 'muted'}">${r.drift > 0 ? '+' : ''}${r.drift.toFixed(1)}</b></span></div>`).join('') })}
    ${panel({ cls: 'core', dot: 'g', title: 'Proposed swaps', info: 'proposed-swaps', sub: 'drafts only · nothing is executed', right: `<span class="chip gold">${p.swaps.length} draft${p.swaps.length === 1 ? '' : 's'}</span>`, body: !ok ? '<div class="empty"><b>Fix your targets</b>Weights must add up to 100% to draft swaps</div>' : p.swaps.length ? p.swaps.map((s, i) => `
      <div class="swap-card"><span class="chip example draft">Draft — approve on your Tangem card</span>
        <div class="m-l">Swap ${i + 1} · ≈ ${usd(s.usd, 0)}${s.cross ? ' · cross-chain' : ''}</div>
        <div class="swap-line"><span>${amt(s.fromAmount)} ${esc(s.from.symbol)}</span><span class="muted" style="font-size:10px">${esc(s.from.chain)}</span><span class="arrow">⇄</span><span>${s.toAmount ? '≈ ' + amt(s.toAmount) : ''} ${esc(s.to.symbol)}</span><span class="muted" style="font-size:10px">${esc(s.to.chain)}</span></div>
        <p>Brings ${esc(s.from.symbol)} back toward target and tops up ${esc(s.to.symbol)}. ${live ? 'Clicking request only creates a Tangem Express intent — you check provider, fee and amount, then tap your card.' : 'In LIVE mode this creates a swap request in the Tangem app; you approve it by tapping your card.'}</p>
        <div style="display:flex;gap:6px;margin-top:8px"><button type="button" class="btn sm ${live ? 'primary' : 'cyan'}" data-req="${i}">${live ? 'Review request' : 'Preview request'}</button></div>
      </div>`).join('') + (p.skipped?.length ? `<div class="note" style="margin-top:8px">${p.skipped.map((x) => `No Tangem Express route for ${esc(x.from)} → ${esc(x.to)}.`).join(' ')}</div>` : '') : `<div class="empty"><b>Within band ✓</b>Every asset is within ±${S.band}% of its target — no swaps needed</div>` })}
    </div>
  </div>`;
  const setT = (k, v) => { S.targets[k] = Math.max(0, Math.min(100, Number(v) || 0)); localStorage.setItem('twc.targetSchema', '2'); saveSettings(); renderRebalance(); };
  $$('[data-tgt]', el).forEach((i) => (i.onchange = () => setT(i.dataset.tgt, i.value)));
  $$('[data-tgtn]', el).forEach((i) => (i.onchange = () => setT(i.dataset.tgtn, i.value)));
  $('#band', el).onchange = (e) => { S.band = Number(e.target.value) || 0; saveSettings(); renderRebalance(); };
  $$('[data-preset]', el).forEach((b) => (b.onclick = () => {
    const pr = PRESETS[b.dataset.preset];
    if (!pr) {
      const held = eligible(); const tot = held.reduce((s, g) => s + g.value, 0) || 1;
      S.targets = Object.fromEntries(held.map((g) => [g.key, +(g.value / tot * 100).toFixed(1)]));
    } else {
      S.targets = { ...pr };
    }
    localStorage.setItem('twc.targetSchema', '2');
    saveSettings(); renderRebalance(); toast(`Target: ${b.dataset.preset}`);
  }));
  $$('[data-req]', el).forEach((b) => (b.onclick = () => requestSwap(p.swaps[Number(b.dataset.req)])));
}
async function requestSwap(s) {
  const live = S.mode === 'live';
  const fromAmt = decStr(s.fromAmount);
  openModal(`<h2>Swap request</h2><div class="sub">${live ? 'Tangem Express · quoting live routes' : 'Preview · demo mode — nothing will be sent'}</div>
    <div class="swap-line"><span>${amt(s.fromAmount)} ${esc(s.from.symbol)}</span><span class="arrow">⇄</span><span>${esc(s.to.symbol)}</span><span class="muted" style="font-size:10px">≈ ${usd(s.usd, 0)}</span></div>
    <div id="reqBody"><div class="note">${live ? 'Asking Tangem Express for a quote…' : 'Demo preview only.'}</div></div>
    <p class="down" id="reqError" hidden></p>
    <div class="row"><button class="btn" data-close>Cancel</button></div>`);
  if (!live) {
    $('#reqBody').innerHTML = `<div class="card-approve"><img src="/logo.svg" alt=""><div><b>Demo only.</b><p style="margin:2px 0 0">In LIVE mode this quotes Tangem Express, then creates a request you approve on your card.</p></div></div>`;
    return;
  }
  let prep;
  try {
    prep = await api('/api/live/prepare-swap', { method: 'POST', body: {
      fromSymbol: s.from.symbol, fromChain: s.from.chain, toSymbol: s.to.symbol, toChain: s.to.chain,
      fromAmount: fromAmt, sendNotification: true,
    } });
  } catch (e) {
    prep = { ok: false, reason: (e.body && (e.body.reason || e.body.error)) || e.message };
  }
  paintPreparedModal('swap', s, prep);
}

function decStr(n, max = 18) {
  if (typeof n === 'string' && /^\d+(\.\d+)?$/.test(n.trim())) {
    const raw = n.trim();
    const [i, f = ''] = raw.split('.');
    const frac = f.slice(0, max).replace(/0+$/, '');
    return frac ? `${i}.${frac}` : i;
  }
  const x = Number(n);
  if (!Number.isFinite(x) || x < 0) return '0';
  // toFixed(18) can emit IEEE residue (0.010634850000000001). Cap display digits.
  return x.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: Math.min(max, 12) });
}

function showReqError(msg) {
  const el = $('#reqError'); if (!el) return toast(msg);
  el.hidden = !msg;
  el.textContent = msg || '';
}

let _statusPoll = null;
function stopStatusPoll() {
  if (_statusPoll && _statusPoll.timer) clearInterval(_statusPoll.timer);
  _statusPoll = null;
  const hintEl = $('#reqStatusHint');
  if (hintEl && hintEl.dataset.auto === '1') hintEl.hidden = true;
}

function statusMarkSvg(phase) {
  if (phase === 'done') {
    return '<svg viewBox="0 0 52 52" class="status-tick" aria-hidden="true"><circle class="status-tick-circle" cx="26" cy="26" r="24"/><path class="status-tick-check" d="M14.5 27.2l8.2 8.2 15.6-16.4"/></svg>';
  }
  if (phase === 'error') {
    return '<svg viewBox="0 0 52 52" class="status-cross" aria-hidden="true"><circle class="status-cross-circle" cx="26" cy="26" r="24"/><path class="status-cross-arm" d="M18 18l16 16"/><path class="status-cross-arm" d="M34 18L18 34"/></svg>';
  }
  return '<svg viewBox="0 0 52 52" class="status-wait" aria-hidden="true"><circle cx="26" cy="26" r="24" fill="none" stroke="currentColor" stroke-width="3" opacity=".3"/><circle class="status-wait-arc" cx="26" cy="26" r="24" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="40 111" stroke-linecap="round"/></svg>';
}

function paintIntentStatus(c, meta) {
  const el = $('#reqStatusOut');
  if (!el) return;
  const view = c || {};
  const phase = view.phase || (view.ok === false ? 'error' : 'pending');
  const cls = phase === 'done' ? 'is-done' : phase === 'error' ? 'is-error' : (phase === 'progress' ? 'is-progress' : 'is-wait');
  const label = view.label || (phase === 'done' ? 'Done' : phase === 'error' ? 'Failed' : 'Waiting for approval in Tangem app');
  const msg = view.message || view.reason || view.error || '';
  const links = Array.isArray(view.links) && view.links.length
    ? view.links
    : ((view.explorerUrl || view.txHash) ? [{ hash: view.txHash, url: view.explorerUrl, label: view.explorerLabel || 'block explorer', role: 'Transaction' }] : []);
  const linkHtml = links.filter((l) => l && (l.url || l.hash)).map((l) => {
    const text = l.hash ? String(l.hash) : (l.label || 'Open');
    const role = l.role ? `<span class="muted">${esc(l.role)} · </span>` : '';
    const where = l.label && l.hash ? ` on ${esc(l.label)}` : '';
    return l.url
      ? `<div class="status-hash">${role}<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>${where}</div>`
      : `<div class="status-hash">${role}<code>${esc(text)}</code></div>`;
  }).join('');
  el.innerHTML = `<div class="status-card ${cls}" role="status" aria-live="polite">
    <div class="status-mark">${statusMarkSvg(phase)}</div>
    <div class="status-body">
      <div class="status-label">${esc(label)}</div>
      ${msg ? `<div class="status-msg">${esc(msg)}</div>` : ''}
      ${linkHtml}
    </div>
  </div>`;
  if (meta && meta.intentId) {
    saveLocalRequest({
      intentId: meta.intentId,
      kind: meta.kind || view.kind,
      phase,
      status: view.status,
      label,
      txHash: view.txHash,
      payinHash: view.payinHash,
      payoutHash: view.payoutHash,
      explorerUrl: view.explorerUrl,
      provider: view.provider || meta.provider,
      fromSymbol: meta.fromSymbol,
      toSymbol: meta.toSymbol,
      fromAmount: meta.fromAmount,
      toAmount: meta.toAmount,
      fromChain: meta.fromChain,
      toChain: meta.toChain,
      chain: meta.fromChain || meta.chain,
      completedAt: view.completedAt,
    });
    if (S.tab === 'activity') renderActivity();
  }
  if (!view.ok && phase === 'error') showReqError(msg);
  else showReqError('');
}

function bindStatusButton(meta) {
  const st = $('#reqStatus');
  if (!st || !meta || !meta.intentId) return;
  const run = async (fromPoll) => {
    if (!fromPoll) { st.disabled = true; st.textContent = 'Checking…'; }
    try {
      const c = await api('/api/live/check-intent', {
        method: 'POST',
        body: {
          intentId: meta.intentId,
          kind: meta.kind,
          network: meta.network || meta.fromChain,
          toNetwork: meta.toNetwork || meta.toChain,
        },
      });
      paintIntentStatus(c, meta);
      if (c.phase === 'done' || c.phase === 'error') {
        stopStatusPoll();
        const hintEl = $('#reqStatusHint');
        if (hintEl) { hintEl.hidden = false; hintEl.dataset.auto = ''; hintEl.textContent = c.phase === 'done' ? '' : (c.message || ''); }
      }
    } catch (e) {
      const body = (e && e.body) || {};
      if (body.phase) paintIntentStatus(body, meta);
      else paintIntentStatus({ ok: false, phase: 'error', label: 'Error', message: body.reason || body.error || e.message || 'Status check failed' }, meta);
    }
    st.disabled = false;
    st.textContent = 'Check status';
  };
  st.onclick = async () => {
    await run(false);
    const current = $('#reqStatusOut .status-card');
    const terminal = current && (current.classList.contains('is-done') || current.classList.contains('is-error'));
    if (terminal) return;
    stopStatusPoll();
    const started = Date.now();
    const hintEl = $('#reqStatusHint');
    if (hintEl) { hintEl.hidden = false; hintEl.dataset.auto = '1'; hintEl.textContent = 'Checking again every 10s for up to 5 min'; }
    _statusPoll = { timer: setInterval(() => {
      if (Date.now() - started > 5 * 60 * 1000) {
        stopStatusPoll();
        const h = $('#reqStatusHint');
        if (h) { h.hidden = false; h.dataset.auto = ''; h.textContent = 'Stopped auto-check after 5 min — click to check again'; }
        return;
      }
      if (!$('#modalBg') || !$('#modalBg').classList.contains('show') || !$('#reqStatus')) { stopStatusPoll(); return; }
      run(true);
    }, 10_000) };
  };
}

function requestMeta(kind, prep, intentId) {
  const d = (prep && prep.display) || {};
  return {
    intentId,
    kind,
    provider: d.provider,
    fromSymbol: d.fromSymbol || d.symbol,
    toSymbol: d.toSymbol,
    fromAmount: d.fromAmount ?? d.amount,
    toAmount: d.toAmount,
    fromChain: d.fromChain || d.chain,
    toChain: d.toChain,
    network: d.fromChain || d.chain || d.network,
    toNetwork: d.toChain,
    chain: d.fromChain || d.chain,
  };
}

function finishRequestCreated({ kind, prep, intentId, deeplink, warning }) {
  const meta = requestMeta(kind, prep, intentId);
  if (intentId) saveLocalRequest({ ...meta, phase: 'pending', status: 'CREATED', label: 'Waiting for approval in Tangem app' });
  const intentHtml = intentId
    ? `<div class="kv"><label>Intent id</label><code style="user-select:all;word-break:break-all">${esc(String(intentId))}</code></div>`
    : '<p class="down">No intent id came back. Check the Tangem app before sending again — a request may already be waiting.</p>';
  const linkHtml = deeplink
    ? `<p><a class="btn primary" href="${esc(deeplink)}">Open in Tangem app</a></p>
       <div class="kv"><label>Deeplink</label><code style="user-select:all;word-break:break-all">${esc(String(deeplink))}</code></div>`
    : '';
  const lead = warning
    ? '<p class="up">Request may already exist on Tangem. Do not send again until you have checked the app.</p>'
    : '<p class="up">Request created. Approve it in the Tangem app — this dashboard cannot sign.</p>';
  $('#reqResult').innerHTML = `${lead}${intentHtml}${linkHtml}
    ${intentId ? '<p><button type="button" class="btn sm cyan" id="reqStatus">Check status</button> <span class="muted" id="reqStatusHint" hidden></span></p><div id="reqStatusOut"></div>' : ''}`;
  if (intentId) {
    paintIntentStatus({ ok: true, phase: 'pending', status: 'CREATED', label: 'Waiting for approval in Tangem app' }, meta);
    bindStatusButton(meta);
  }
  if (S.tab === 'activity') renderActivity();
}

function paintPreparedModal(kind, src, prep) {
  $$('#modal > .row').forEach((r) => r.remove());
  const errEl = () => { if (!$('#reqError')) { const p = document.createElement('p'); p.className = 'down'; p.id = 'reqError'; $('#modal')?.appendChild(p); } return $('#reqError'); };
  errEl();
  if (!prep?.ok) {
    showReqError(prep?.reason || prep?.error || 'Tangem could not prepare this request');
    const body = $('#reqBody');
    if (body) body.innerHTML = `<div class="empty"><b>This action cannot be sent</b>${esc(prep?.reason || 'No Express route or quote.')}</div>`;
    return;
  }
  showReqError('');
  const d = prep.display || {};
  const quoteBlock = kind === 'swap' ? `
    <div class="kv"><label>Provider</label><span class="cyan">${esc(d.provider)}</span></div>
    <div class="kv"><label>Rate</label><span>${esc(d.rateType)}${d.txType ? ` · ${esc(d.txType)}` : ''}</span></div>
    <div class="kv"><label>You send</label><span>${amt(d.fromAmount)} ${esc(d.fromSymbol)} <small class="muted">${esc(d.fromChain || '')} · ${esc(d.fromAddressHint || '')}</small></span></div>
    <div class="kv"><label>You receive (est.)</label><span class="up">≈ ${amt(d.toAmount)} ${esc(d.toSymbol)} <small class="muted">${esc(d.toChain || '')} · ${esc(d.payoutAddressHint || '')}</small></span></div>
    ${d.expiresAt ? `<div class="kv"><label>Quote expires</label><span>${esc(fmtTime(d.expiresAt))}</span></div>` : ''}
    ${d.averageDuration ? `<div class="kv"><label>Typical time</label><span>~${Math.round(d.averageDuration / 60)} min</span></div>` : ''}
  ` : `
    <div class="kv"><label>Send</label><span>${esc(d.amount)} ${esc(d.symbol)} <small class="muted">${esc(d.chain || '')}</small></span></div>
    <div class="kv"><label>From</label><span>${esc(d.fromAddressHint)}</span></div>
    <div class="kv"><label>To</label><span>${esc(d.toAddressHint)}</span></div>
  `;
  $('#reqBody').innerHTML = `
    <div class="card-approve"><img src="/logo.svg" alt=""><div><b>You stay in control.</b><p style="margin:2px 0 0">This only creates a request. Nothing is signed until you check the details in the Tangem app and tap your card.</p></div></div>
    ${quoteBlock}
    <div class="kv"><label>MCP tool</label><span class="cyan">${esc(prep.tool)}</span></div>
    <label class="kv" style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="reqNotify" checked> <span>Notify me on the Tangem app (push)</span></label>
    <div class="row" style="margin-top:12px"><button class="btn" data-close>Cancel</button><button class="btn primary" id="reqSend">Send to Tangem app</button></div>
    <div id="reqResult"></div>`;
  const btn = $('#reqSend');
  btn.onclick = async () => {
    const notify = $('#reqNotify') ? $('#reqNotify').checked : true;
    const args = JSON.parse(JSON.stringify(prep.args));
    if (kind === 'swap') args.sendNotification = notify;
    else if (args.request) args.request.sendNotification = notify;
    btn.disabled = true; btn.textContent = 'Sending…'; showReqError('');
    try {
      const r = await api('/api/live/request', { method: 'POST', body: { tool: prep.tool, args, confirmed: true } });
      const parsed = r.parsed || {};
      const intentId = parsed.intentId || parsed.id;
      const deeplink = parsed.deeplink;
      finishRequestCreated({ kind, prep, intentId, deeplink });
      btn.textContent = 'Sent ✓';
    } catch (e) {
      const parsed = e.body && e.body.parsed;
      if (parsed && (parsed.intentId || parsed.deeplink)) {
        // Write succeeded on Tangem but the MCP envelope failed validation — still show the request.
        const intentId = parsed.intentId || parsed.id;
        const deeplink = parsed.deeplink;
        finishRequestCreated({ kind, prep, intentId, deeplink, warning: true });
        btn.textContent = 'Sent ✓';
      } else {
        btn.disabled = false; btn.textContent = 'Send to Tangem app';
        showReqError((e.body && (e.body.error || e.body.reason)) || e.message || 'Tangem rejected the request');
      }
    }
  };
}

async function requestSend(asset) {
  if (!asset) return;
  const live = S.mode === 'live';
  openModal(`<h2>Send ${esc(asset.symbol)}</h2><div class="sub">${live ? 'Tangem MCP · request only' : 'Preview · demo mode — nothing will be sent'}</div>
    <div class="kv"><label>Asset</label><span>${esc(asset.symbol)} · ${esc(asset.chain)} · bal ${amt(asset.amount)}</span></div>
    <div class="kv"><label>Amount</label><input class="txt" id="sendAmt" placeholder="0.0" value=""></div>
    <div class="kv"><label>To address</label><input class="txt" id="sendTo" placeholder="Recipient address" style="width:100%"></div>
    <div class="kv"><label>Memo (optional)</label><input class="txt" id="sendMemo" placeholder="Only if the recipient requires one"></div>
    <p class="down" id="reqError" hidden></p>
    <div id="reqBody"></div>
    <div class="row"><button class="btn" data-close>Cancel</button>${live ? '<button class="btn primary" id="sendPrep">Review request</button>' : '<button class="btn gold" data-close>Got it</button>'}</div>`);
  const prepBtn = $('#sendPrep'); if (!prepBtn) return;
  prepBtn.onclick = async () => {
    showReqError('');
    const amount = ($('#sendAmt')?.value || '').trim();
    const toAddress = ($('#sendTo')?.value || '').trim();
    if (!amount || !toAddress) return showReqError('Enter an amount and a recipient address');
    prepBtn.disabled = true; prepBtn.textContent = 'Preparing…';
    let prep;
    try {
      prep = await api('/api/live/prepare-send', { method: 'POST', body: { symbol: asset.symbol, chain: asset.chain, amount, toAddress, memo: ($('#sendMemo')?.value || '').trim() || undefined, sendNotification: true } });
    } catch (e) {
      prep = { ok: false, reason: (e.body && (e.body.reason || e.body.error)) || e.message };
    }
    prepBtn.disabled = false; prepBtn.textContent = 'Review request';
    if (!prep?.ok) { showReqError(prep?.reason || 'Cannot prepare this send'); return; }
    paintPreparedModal('send', asset, prep);
  };
}


// ── TAB 4: GUARDIAN ─────────────────────────────────────────────────────────
const RULE_LABEL = { largeOutflow: 'Large outflow', airdrop: 'New token airdrop', unverified: 'Scam-looking token', newCounterparty: 'New recipient', spike: 'Unusual activity', concentration: 'Concentration', dust: 'Dust' };
const RULE_META = {
  largeOutflow: ['Large outflows', (r) => `Alert when a send is over <input class="num" data-rk="largeOutflow.usd" value="${r.usd}"> USD or <input class="num" style="width:54px" data-rk="largeOutflow.pct" value="${r.pct}"> % of the wallet`],
  airdrop: ['New token airdrops', () => 'Alert when a token you never bought shows up (spam & drainer bait)'],
  unverified: ['Scam-looking tokens', () => 'Names with links, "claim/reward" lures, or fake USDT/ETH contracts'],
  newCounterparty: ['New recipients', (r) => `First-time recipient over <input class="num" data-rk="newCounterparty.minUsd" value="${r.minUsd}"> USD (address-poisoning guard)`],
  spike: ['Unusual activity', (r) => `24h transaction count over <input class="num" style="width:54px" data-rk="spike.factor" value="${r.factor}">× your normal pace`],
  concentration: ['Concentration', (r) => `One asset above <input class="num" style="width:54px" data-rk="concentration.pct" value="${r.pct}"> % of the wallet`],
  dust: ['Dust', (r) => `Balances under <input class="num" style="width:54px" data-rk="dust.usd" value="${r.usd}"> USD`],
};
function renderGuardian() {
  const el = $('#tab-guardian'); if (!S.snap) { el.innerHTML = emptyState(); return; }
  const al = S.alerts, high = al.filter((a) => a.sev === 'high').length, med = al.filter((a) => a.sev === 'med').length;
  const word = high ? 'ATTENTION' : med ? 'REVIEW' : 'ALL CLEAR', wc = high ? 'var(--red)' : med ? 'var(--amber)' : 'var(--green)';
  el.innerHTML = `
  ${tabIntro('guardian', 'Guardian', 'Read-only rules on balances and activity, explained in plain English. Guardian never moves funds.')}
  <div class="grid g-12">
    <div class="grid">
    ${panel({ cls: 'core', dot: high ? 'bad' : 'ok', title: 'Guardian status', info: 'guardian-status', sub: 'watching balances & activity', right: sampleChip(), body: `<div class="status-word" style="color:${wc};text-shadow:0 0 24px ${wc}66">${word}</div>
      <div class="mini-grid" style="margin-top:12px"><div class="mini"><div class="m-l">High</div><div class="m-v down">${high}</div></div><div class="mini"><div class="m-l">Medium</div><div class="m-v amber">${med}</div></div><div class="mini"><div class="m-l">Info</div><div class="m-v cyan">${al.length - high - med}</div></div></div>
      <div class="note" style="margin-top:10px">Guardian is read-only: it explains what it sees and suggests a next step. It can never move funds.</div>` })}
    ${panel({ cls: 'amber', title: 'Rules', info: 'rules', sub: 'tune thresholds · saved locally', body: Object.entries(RULE_META).map(([k, [name, desc]]) => `<div class="rule"><div class="sw ${S.rules[k].on ? 'on' : ''}" data-rule="${k}"></div><div><h5>${name}</h5><p>${desc(S.rules[k])}</p></div><span class="chip">${al.filter((a) => a.rule === RULE_LABEL[k]).length}</span></div>`).join('') })}
    </div>
    ${panel({ cls: 'purple', dot: '', title: 'Alerts', info: 'alerts', sub: 'plain-English explanations', right: `<span class="chip purple">${al.length}</span>`, body: al.length ? al.map((a) => `<div class="alert ${a.sev}"><span class="sev"></span><div><div style="display:flex;gap:6px;align-items:center;margin-bottom:3px"><span class="chip ${a.sev === 'high' ? 'red' : a.sev === 'med' ? 'amber' : 'cyan'}">${a.sev === 'med' ? 'medium' : a.sev === 'low' ? 'info' : 'high'}</span><span class="chip">${esc(a.rule)}</span></div><h4>${esc(a.title)}</h4><p>${esc(a.text)}</p><div class="todo">→ ${esc(a.todo)}</div></div><time>${ago(a.time)}</time></div>`).join('') : '<div class="empty"><b>All clear</b>No rule fired on the current data</div>' })}
  </div>`;
  $$('[data-rule]', el).forEach((s) => (s.onclick = () => { S.rules[s.dataset.rule].on = !S.rules[s.dataset.rule].on; saveSettings(); recompute(); }));
  $$('[data-rk]', el).forEach((i) => (i.onchange = () => { const [k, f] = i.dataset.rk.split('.'); S.rules[k][f] = Number(i.value) || 0; saveSettings(); recompute(); }));
}

// ── TAB 5: YIELD ────────────────────────────────────────────────────────────
async function loadYields() {
  if (S.mode === 'demo' || !S.assets.length) { const r = await api('/api/yields?mode=demo').catch(() => null); S.yields = { source: 'example', options: r?.options || [] }; return; }
  const syms = [...new Set(S.assets.filter((a) => a.valueUsd > 1).map((a) => a.symbol))], chains = [...new Set(S.assets.map((a) => a.chain))];
  S.yields = await api(`/api/yields?symbols=${syms.join(',')}&chains=${encodeURIComponent(chains.join(','))}`).catch(() => ({ source: 'unavailable', options: [] }));
}
function idleYield() {
  const opts = (S.yields?.options || []);
  const best = (sym, chain) => opts.filter((o) => o.symbol === sym && (!chain || o.chain === chain)).sort((a, b) => b.apy - a.apy)[0] || opts.filter((o) => o.symbol === sym).sort((a, b) => b.apy - a.apy)[0];
  return S.assets.filter((a) => a.valueUsd >= 1 && a.verified !== false && (STABLES.has(a.symbol) || STAKEABLE_IN_APP.has(a.symbol))).map((a) => ({ a, o: best(a.symbol, a.chain) })).filter((x) => x.o);
}
function renderYield() {
  const el = $('#tab-yield'); if (!S.assets.length) { el.innerHTML = emptyState(); return; }
  const ex = !S.yields || S.yields.source === 'example' || S.yields.source === 'unavailable';
  const opts = (S.yields?.options || []);
  const idle = idleYield();
  const idleUsd = idle.reduce((s, x) => s + x.a.valueUsd, 0), yearly = idle.reduce((s, x) => s + x.a.valueUsd * x.o.apy / 100, 0);
  el.innerHTML = `
  ${tabIntro('yield', 'Yield finder', 'Idle stables and stakeable assets, with listed options. Demo shows example rates; Live uses DeFiLlama.')}
  <div class="grid g-3">
    ${panel({ cls: 'core', dot: 'g', title: 'Idle capital', info: 'idle-capital', sub: 'stables & stakeable assets not earning', right: ex ? '<span class="chip example">Example rates</span>' : '<span class="chip green">DeFiLlama · live rates</span>', body: `<div class="big-num gold">${usd(idleUsd, 0)}</div><div class="note">${idle.length} positions could be earning</div>` })}
    ${panel({ cls: 'green', dot: 'ok', title: 'Potential yearly', info: 'potential-yearly', sub: 'at best listed APY', body: `<div class="big-num up">+${usd(yearly, 0)}</div><div class="note">≈ ${usd(yearly / 12, 0)}/month · blended ${(idleUsd ? yearly / idleUsd * 100 : 0).toFixed(2)}% APY</div>` })}
    ${panel({ cls: 'cyan', dot: 'c', title: 'How it works', info: 'how-yield', sub: 'safety first', body: `<div class="note">Native staking (SOL, POL, TRX, TON…) runs <b>inside the Tangem app</b>. DeFi options need a swap/deposit that you approve on your card. The MCP itself can only request <b>swaps and transfers</b>.</div>` })}
  </div>
  <div class="grid g-2">
    ${panel({ cls: 'gold', dot: 'g', title: 'Your idle assets', info: 'idle-assets', sub: 'best option per holding', wm: ex ? 'EXAMPLE' : '', body: idle.length ? `<div class="tbl-wrap"><table><thead><tr><th>Holding</th><th class="r">Value</th><th>Best option</th><th class="r">APY</th><th class="r">Est. / year</th><th>Action</th></tr></thead><tbody>${idle.map(({ a, o }, i) => `<tr><td><div class="tok">${tokIc(a, i)}<div><b>${esc(a.symbol)}</b><small>${esc(a.chain)}</small></div></div></td><td class="r">${usd(a.valueUsd, 0)}</td><td>${esc(o.project)}${o.inApp ? ' <span class="chip cyan">in app</span>' : ''}</td><td class="r up">${o.apy.toFixed(2)}%</td><td class="r gold">+${usd(a.valueUsd * o.apy / 100, 0)}</td><td><button type="button" class="btn sm" disabled title="Tangem MCP cannot deposit into yield protocols">Can\'t execute via MCP</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><b>Nothing idle</b>No stables or stakeable assets found</div>' })}
    ${panel({ cls: 'purple', title: 'Options for your tokens', info: 'yield-options', sub: ex ? 'example data — not live rates' : `source: ${esc(S.yields?.source)}`, right: ex ? '<span class="chip example">Example</span>' : '', wm: ex ? 'EXAMPLE' : '', body: `<div class="tbl-wrap" style="max-height:420px"><table><thead><tr><th>Token</th><th>Network</th><th>Protocol</th><th>Type</th><th class="r">APY</th><th class="r">TVL</th><th>Risk</th></tr></thead><tbody>${opts.filter((o) => S.assets.some((a) => a.symbol === o.symbol)).sort((a, b) => b.apy - a.apy).map((o) => `<tr><td><b style="color:var(--fg)">${esc(o.symbol)}</b></td><td>${esc(o.chain)}</td><td>${esc(o.project)}</td><td>${esc(o.kind)}</td><td class="r up">${o.apy.toFixed(2)}%</td><td class="r">${o.tvlUsd ? usd(o.tvlUsd, 0) : '—'}</td><td><span class="chip ${o.risk === 'Low' ? 'green' : 'amber'}">${esc(o.risk)}</span></td></tr>`).join('')}</tbody></table></div><div class="note" style="margin-top:8px">${ex ? 'EXAMPLE rates for the demo. LIVE mode pulls real pools from DeFiLlama for the tokens in your wallet.' : 'Rates change constantly; DYOR. Not financial advice.'}</div>` })}
  </div>`;
}


// ── TAB 6: DEEPSEEK AGENT ───────────────────────────────────────────────────
const AG = { status: null, reports: [], sel: null, seen: new Set(), unseen: 0, first: true, notify: localStorage.getItem('twc.notify') === '1', ctxTimer: null };
const shortAddr = (a) => (a && a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-4) : a);
function agentContext() {
  if (!S.snap || !S.assets.length) return null;
  const p = plan();
  return {
    mode: S.mode, sample: !!S.snap.sample, wallet: S.snap.wallet?.name, generatedAt: new Date().toISOString(), currency: 'USD',
    totals: { valueUsd: +S.total.toFixed(2), change24hPct: +S.ch24.toFixed(2), change7dPct: +S.ch7.toFixed(2) },
    health: { score: S.health.score, reasons: S.health.why, stablePct: +S.health.stable.toFixed(2) },
    assets: S.assets.map((a) => ({ symbol: a.symbol, name: a.name, chain: a.chain, amount: a.amount, priceUsd: a.priceUsd ?? null, valueUsd: +(a.valueUsd || 0).toFixed(2), weightPct: +a.weight.toFixed(2), change24hPct: a.ch24 ?? null, change7dPct: a.ch7 ?? null, verified: a.verified ?? null, flags: a.flags.map((f) => f.k) })),
    allocationByChain: S.byChain.map((g) => ({ chain: g.key, valueUsd: +g.value.toFixed(2), pct: +(g.value / S.total * 100).toFixed(2) })),
    activity: (S.snap.activity || []).slice(0, 30).map((t) => ({ time: t.time, type: t.type, asset: t.asset, amount: t.amount, toAsset: t.toAsset, toAmount: t.toAmount, valueUsd: txValue(t).v ?? null, chain: t.chain, counterparty: shortAddr(t.counterparty), note: t.note })),
    rebalance: { bandPct: S.band, rows: p.rows.map((r) => ({ symbol: r.k, currentPct: +r.cur.toFixed(2), targetPct: +r.tgt.toFixed(2), driftPct: +r.drift.toFixed(2) })), proposedSwaps: p.swaps.map((x) => ({ from: x.from.symbol, fromChain: x.from.chain, to: x.to.symbol, toChain: x.to.chain, usd: +x.usd.toFixed(2) })) },
    alerts: S.alerts.map((a) => ({ severity: a.sev === 'med' ? 'medium' : a.sev, rule: a.rule, title: a.title, text: a.text, todo: a.todo })),
    yieldSource: S.yields?.source, yieldIdeas: idleYield().map(({ a, o }) => ({ asset: a.symbol, chain: a.chain, valueUsd: +a.valueUsd.toFixed(2), project: o.project, kind: o.kind, apy: o.apy, estYearlyUsd: +(a.valueUsd * o.apy / 100).toFixed(2), example: !!o.example })),
  };
}
function pushAgentContext() { clearTimeout(AG.ctxTimer); AG.ctxTimer = setTimeout(() => { const c = agentContext(); if (c) api('/api/agent/context', { method: 'POST', body: c }).catch(() => {}); }, 400); }
setInterval(pushAgentContext, 60_000); // heartbeat: tells the server the dashboard is open
async function agentPoll() {
  try {
    const [st, rp] = await Promise.all([api('/api/agent/status'), api('/api/agent/reports')]);
    AG.status = st; const fresh = rp.reports.filter((r) => !AG.seen.has(r.id));
    if (!AG.first) for (const r of fresh) {
      if (r.trigger === 'auto') { toast(`Agent auto-report: ${r.summary}`); if (S.tab !== 'agent') AG.unseen++; }
      if (AG.notify && (r.urgency === 'high' || r.urgency === 'medium') && 'Notification' in window && Notification.permission === 'granted') new Notification(`Tangem agent · ${r.urgency.toUpperCase()}`, { body: r.summary, icon: '/logo.svg', tag: r.id });
    }
    fresh.forEach((r) => AG.seen.add(r.id)); AG.first = false;
    const wasLatest = !AG.sel || AG.sel === AG.reports[0]?.id;
    if (fresh.length && (wasLatest || fresh.some((r) => r.trigger === 'manual'))) AG.sel = rp.reports[0]?.id;
    AG.reports = rp.reports; renderAgent();
  } catch {}
}
setInterval(agentPoll, 10_000);
const urgCls = (u) => ({ high: 'red', medium: 'amber', low: 'cyan', none: 'green' }[u] || '');
const fmtLocal = (iso) => iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' local' : '—';
function renderAgent() {
  const el = $('#tab-agent'); if (!el) return;
  const b = $('#agentBadge'); if (b) { b.textContent = AG.unseen; b.classList.toggle('show', AG.unseen > 0); }
  const st = AG.status; if (!st) { el.innerHTML = '<div class="loading"><span class="spin" style="border-color:rgba(255,255,255,.2);border-top-color:var(--cyan)"></span> Loading agent…</div>'; return; }
  const r = AG.reports.find((x) => x.id === AG.sel) || AG.reports[0];
  const provLabel = st.provider === 'deepseek' ? 'DeepSeek direct' : st.provider === 'openrouter' ? 'OpenRouter → DeepSeek' : 'Sample · no key';
  const au = st.auto;
  el.innerHTML = `
  ${tabIntro('agent', 'AI agent', 'A DeepSeek analyst that reads this snapshot and writes a report. Drafts stay drafts until you approve them on your card.')}
  <div class="grid agent-layout" style="grid-template-columns:minmax(300px,380px) 1fr;align-items:start">
    <div class="grid">
      ${panel({ cls: 'core', dot: st.hasKey ? 'ok' : 'g', title: 'DeepSeek agent', info: 'deepseek-agent', sub: 'reads your snapshot · proposes only', right: `<span class="chip ${st.hasKey ? 'green' : 'example'}">${esc(provLabel)}</span>`, body: `
        <button class="btn primary scan-btn" id="agScan" ${st.scanning ? 'disabled' : ''}>${st.scanning ? '<span class="spin"></span> Scanning wallet…' : '◎ Scan now'}</button>
        <div class="kv" style="margin-top:10px"><label>Model</label><select id="agModel" ${st.hasKey ? '' : 'disabled'}>${st.models.map((m) => `<option ${m === st.model ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
        <div class="kv"><label>Wallet data</label><span>${S.snap?.sample ? '<span class="gold">Demo sample wallet</span>' : S.mode === 'live' ? '<span class="up">Live Tangem wallet</span>' : esc(S.mode)}</span></div>
        <div class="kv"><label>Snapshot sent</label><span>${st.contextAt ? ago(st.contextAt) : '—'}</span></div>
        ${st.lastError ? `<p class="down" style="font-family:var(--mono);font-size:10px">${esc(st.lastError)}</p>` : ''}
        ${st.hasKey ? '' : `<div class="keynote"><b>Add a key to use real DeepSeek</b>Put <code>DEEPSEEK_API_KEY=…</code> or <code>OPENROUTER_API_KEY=…</code> in <code>.env</code> (see README) and restart. Until then, reports are a <strong class="gold">SAMPLE</strong> built locally from your dashboard data.</div>`}
        <div class="note" style="margin-top:8px">Sends balances, allocation, flags, activity (shortened addresses), drift, alerts and yield options only. No keys or seed phrases exist in this app.</div>` })}
      ${panel({ cls: 'amber', dot: au.enabled ? 'ok' : '', title: 'Auto-report', info: 'auto-report', sub: 'server-side · while the app is open', right: `<div class="sw ${au.enabled ? 'on' : ''}" id="agAuto"></div>`, body: `
        <div class="tools">${st.intervals.map((i) => `<button class="fchip ${au.interval === i ? 'on' : ''}" data-agint="${i}">${i}</button>`).join('')}</div>
        <div class="kv"><label>Status</label><span class="${au.enabled ? 'up' : 'muted'}">${au.enabled ? `On · every ${esc(au.interval)}${au.intervalMs < 60000 ? ` (test ${Math.round(au.intervalMs / 1000)}s)` : ''}` : 'Off'}</span></div>
        <div class="kv"><label>Next run</label><span id="agNext">${au.nextAt ? fmtLocal(au.nextAt) : '—'}</span></div>
        <div class="kv"><label>Last run</label><span>${au.lastAt ? `${fmtLocal(au.lastAt)}<br><small class="muted">${esc(au.lastOutcome || '')}</small>` : '—'}</span></div>
        <div class="rule" style="border-top:1px solid var(--line);margin-top:6px"><div class="sw ${AG.notify ? 'on' : ''}" id="agNotify"></div><div><h5>Browser notifications</h5><p>Ping me when a report is urgent (high/medium)</p></div><span></span></div>` })}
      ${panel({ title: 'Report history', info: 'report-history', sub: 'local time', right: `<span class="chip">${AG.reports.length}</span>${AG.reports.length ? '<button class="btn sm" id="agClear">Clear</button>' : ''}`, body: AG.reports.length ? `<div class="hist">${AG.reports.map((x) => `<button type="button" class="hist-item ${r && x.id === r.id ? 'on' : ''}" data-agsel="${x.id}" aria-pressed="${r && x.id === r.id}"><div class="hi-top"><time class="hi-time">${esc(fmtLocal(x.createdAt))}</time><span class="chip">${esc(x.sample ? 'SAMPLE' : (x.model || x.provider || 'model'))}</span>${x.walletSample ? '<span class="chip gold">Demo wallet</span>' : ''}<span class="hi-score">${x.health && x.health.score != null ? x.health.score + '/100' : '—'}</span><span class="chip ${urgCls(x.urgency)}">${esc(x.urgency || 'none')}</span></div><div class="hi-t">${esc(x.summary)}</div></button>`).join('')}</div>` : '<div class="empty"><b>No reports yet</b>Run Scan now to generate the first one</div>' })}
    </div>
    <div class="grid">${r ? agentReportView(r) : `<div class="panel core"><div class="empty" style="padding:72px 28px"><b>Your AI wallet analyst</b>Run Scan now for a health breakdown, risk warnings, rebalance drafts and yield ideas. Or switch on Auto-report for a scheduled one. Suggestions stay drafts until you approve them on your Tangem card.</div></div>`}</div>
  </div>`;
  $('#agScan', el).onclick = agentScan;
  const ms = $('#agModel', el); if (ms) ms.onchange = async () => { AG.status = await api('/api/agent/model', { method: 'POST', body: { model: ms.value } }); toast(`Model: ${ms.value}`); };
  $('#agAuto', el).onclick = async () => { pushAgentContext(); AG.status = await api('/api/agent/auto', { method: 'POST', body: { enabled: !au.enabled } }); toast(AG.status.auto.enabled ? `Auto-report on · every ${AG.status.auto.interval}` : 'Auto-report off'); renderAgent(); };
  $$('[data-agint]', el).forEach((x) => (x.onclick = async () => { AG.status = await api('/api/agent/auto', { method: 'POST', body: { interval: x.dataset.agint } }); renderAgent(); }));
  $('#agNotify', el).onclick = async () => {
    if (!AG.notify && 'Notification' in window && Notification.permission !== 'granted') { const p = await Notification.requestPermission(); if (p !== 'granted') return toast('Notifications blocked by the browser'); }
    AG.notify = !AG.notify; localStorage.setItem('twc.notify', AG.notify ? '1' : '0'); renderAgent();
  };
  const cl = $('#agClear', el); if (cl) cl.onclick = async () => { await api('/api/agent/reports', { method: 'DELETE' }); AG.reports = []; AG.sel = null; renderAgent(); };
  $$('[data-agsel]', el).forEach((x) => (x.onclick = () => { AG.sel = x.dataset.agsel; renderAgent(); }));
  $$('[data-agreq]', el).forEach((x) => (x.onclick = () => agentDraftToRequest(r.rebalance[Number(x.dataset.agreq)])));
}
function agentReportView(r) {
  const hc = r.health.score >= 80 ? 'var(--green)' : r.health.score >= 60 ? 'var(--amber)' : 'var(--red)';
  const model = r.sample ? 'Sample generator' : (r.model || r.provider || 'model');
  const rows = r.health.breakdown || [];
  return `
  ${panel({ cls: 'core', dot: r.urgency === 'high' ? 'bad' : r.urgency === 'medium' ? 'wait' : 'ok', title: 'Agent report', info: 'agent-report', sub: `${fmtLocal(r.createdAt)} · ${r.trigger} · ${esc(model)}${r.ms ? ` · ${(r.ms / 1000).toFixed(1)}s` : ''}`, right: `${r.sample ? '<span class="chip example">Sample report</span>' : '<span class="chip green">DeepSeek</span>'}${r.walletSample ? '<span class="chip gold">Demo wallet</span>' : ''}<span class="chip ${urgCls(r.urgency)}">Urgency · ${esc(r.urgency)}</span>`, body: `<div class="rpt-meta"><span class="chip">Health ${r.health.score}/100</span><span class="chip">${esc(r.walletMode || (r.walletSample ? 'demo' : ''))}</span>${r.usage && r.usage.total_tokens ? `<span class="chip">${r.usage.total_tokens.toLocaleString()} model tokens</span>` : ''}</div><div class="agent-summary md">${md(r.summary)}</div>` })}
  <div class="grid g-2 rpt-section">
    ${panel({ cls: 'cyan', dot: 'c', title: 'Health breakdown', info: 'health-breakdown', sub: 'every deduction listed', body: `<div class="ring-wrap">${ring(r.health.score, hc, 96, 'score')}<div class="md" style="flex:1">${md(r.health.explanation || 'No explanation returned.')}</div></div>
      <div style="margin-top:12px">${rows.length ? rows.map((x) => `<div class="bd-row"><span class="bd-i ${x.impact < 0 ? 'down' : x.impact > 0 ? 'up' : 'muted'}">${x.impact > 0 ? '+' : ''}${x.impact}</span><div><b>${esc(x.factor)}</b><div class="md">${md(x.detail)}</div></div></div>`).join('') : '<div class="empty"><b>No deductions</b>The analyst listed no score adjustments.</div>'}</div>` })}
    ${panel({ cls: 'red', dot: (r.risks || []).some((x) => x.severity === 'high') ? 'bad' : 'ok', title: 'Risk warnings', info: 'risk-warnings', sub: 'alerts raised in this report', right: `<span class="chip">${(r.risks || []).length}</span>`, body: (r.risks || []).length ? r.risks.map((x) => `<div class="alert ${x.severity === 'high' ? 'high' : x.severity === 'medium' ? 'med' : 'low'}" style="grid-template-columns:auto 1fr"><span class="sev"></span><div><h4>${esc(x.title)}</h4><div class="md">${md(x.detail)}</div>${x.action ? `<div class="todo">→ ${esc(x.action)}</div>` : ''}</div></div>`).join('') : '<div class="empty"><b>No risks flagged</b>The analyst did not raise any alerts.</div>' })}
    ${panel({ cls: 'gold', dot: 'g', title: 'Rebalance opportunities', info: 'rebalance-opps', sub: 'drafts · approve on your Tangem card', right: `<span class="chip gold">${(r.rebalance || []).length}</span>`, body: (r.rebalance || []).length ? r.rebalance.map((x, i) => `<div class="swap-card"><span class="chip example draft">Draft — approve on card</span><div class="m-l">Opportunity ${i + 1} · ≈ ${usd(x.amountUsd, 0)}</div><div class="swap-line"><span>${x.fromAmount ? amt(x.fromAmount) + ' ' : ''}${esc(x.from)}</span><span class="muted" style="font-size:10px">${esc(x.fromChain || '')}</span><span class="arrow">⇄</span><span>${esc(x.to)}</span><span class="muted" style="font-size:10px">${esc(x.toChain || '')}</span></div><div class="md">${md(x.reason)}</div><div style="margin-top:8px"><button class="btn sm ${S.mode === 'live' ? 'primary' : 'cyan'}" data-agreq="${i}">${S.mode === 'live' ? 'Review & send to Tangem app' : 'Preview request'}</button></div></div>`).join('') : '<div class="empty"><b>No swaps needed</b>The analyst stayed inside your rebalance band.</div>' })}
    ${panel({ cls: 'green', dot: 'ok', title: 'Yield ideas', info: 'yield-ideas', sub: r.walletSample || r.sample ? 'based on example rates' : 'based on live rates', body: (r.yield || []).length ? r.yield.map((y) => `<div class="flag ok"><div class="ic">%</div><div><h4>${esc(y.asset)} <span class="muted" style="font-weight:500">· ${esc(y.chain)}</span> <span class="chip green">${Number(y.estApy).toFixed(2)}% APY</span> <span class="chip gold">+${usd(y.estYearlyUsd, 0)}/yr</span></h4><div class="md">${md(y.idea)}</div></div></div>`).join('') : '<div class="empty">No yield ideas in this report</div>' })}
  </div>
  ${panel({ title: 'Analyst summary', info: 'agent-report', sub: 'full write-up', body: `<div class="md">${md(r.summary)}</div>${r.health && r.health.explanation ? `<div class="md" style="margin-top:12px">${md(r.health.explanation)}</div>` : ''}` })}
`;
}

async function agentScan() {
  const c = agentContext(); if (!c) return toast('Load a wallet first');
  await api('/api/agent/context', { method: 'POST', body: c });
  if (AG.status) { AG.status.scanning = true; renderAgent(); }
  try { const r = await api('/api/agent/scan', { method: 'POST' }); AG.seen.add(r.id); AG.sel = r.id; toast(`Report ready · urgency ${r.urgency}`); if (AG.notify && r.urgency === 'high' && 'Notification' in window && Notification.permission === 'granted') new Notification('Tangem agent · HIGH', { body: r.summary, icon: '/logo.svg' }); }
  catch (e) { toast(e.message); }
  await agentPoll();
}
function agentDraftToRequest(d) {
  const from = S.assets.find((a) => a.symbol === d.from && a.chain === d.fromChain && a.verified !== false) || S.assets.find((a) => a.symbol === d.from && a.verified !== false);
  if (!from || !from.priceUsd) return toast(`${d.from} not found in wallet`);
  const to = S.assets.find((a) => a.symbol === d.to && a.chain === d.toChain) || S.assets.find((a) => a.symbol === d.to) || { symbol: d.to, chain: d.toChain || from.chain };
  requestSwap({ from, to, usd: d.amountUsd, fromAmount: d.amountUsd / from.priceUsd, toAmount: S.prices[to.symbol]?.price ? d.amountUsd / S.prices[to.symbol].price : undefined, cross: from.chain !== to.chain });
}

// ── TAB 7: MCP CONSOLE ──────────────────────────────────────────────────────
let consoleSel = null;
function renderConsole() {
  const el = $('#tab-console'); const m = S.mcp; const tools = m.tools || [];
  const roles = ['balances', 'activity', 'addresses', 'pay', 'swap', 'transfer', 'status'];
  el.innerHTML = `
  ${tabIntro('console', 'MCP console', 'Connection status, tools and role mapping. Request-type tools stay blocked unless you confirm them.')}
  <div class="grid g-3">
    ${panel({ cls: 'core', dot: m.status === 'connected' ? 'ok' : m.status === 'error' ? 'bad' : m.status === 'disconnected' ? '' : 'wait', title: 'Tangem MCP', info: 'mcp-status', sub: esc(m.mcpUrl || 'https://mcp.tangem.org/mcp'), right: `<span class="chip ${m.status === 'connected' ? 'green' : m.status === 'error' ? 'red' : 'amber'}">${esc(m.status)}</span>`, body: `
      <div class="kv"><label>Transport</label><span>${esc(m.transport || '—')}</span></div>
      <div class="kv"><label>Server</label><span>${esc(m.serverInfo ? `${m.serverInfo.name} ${m.serverInfo.version || ''}` : '—')}</span></div>
      <div class="kv"><label>Tools</label><span>${tools.length}</span></div>
      ${m.authUrl ? `<p><a class="btn primary" href="${esc(m.authUrl)}" target="_blank" rel="noopener">Open Tangem authorisation (QR) ↗</a></p>` : ''}
      ${m.error ? `<p class="down" style="font-family:var(--mono);font-size:10px">${esc(m.error)}</p>` : ''}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><button class="btn sm cyan" id="cConnect">${m.status === 'connected' ? 'Reconnect' : 'Connect'}</button><button class="btn sm" id="cDisc">Disconnect</button><button class="btn sm gold" id="cImport">Import JSON</button></div>` })}
    ${panel({ cls: 'cyan', title: 'Role mapping', info: 'role-mapping', sub: 'auto-detected · pin to override', span: 'span2', body: `${roles.map((r) => `<div class="kv"><label>${r}</label><span style="display:flex;gap:6px"><select data-role="${r}" style="flex:1"><option value="">${S.mcpRoles?.[r] ? `auto: ${esc(S.mcpRoles[r])}` : '— none —'}</option>${tools.map((t) => `<option ${S.mcpMap?.[r]?.tool === t.name ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select><input class="txt" data-rargs="${r}" placeholder='args JSON e.g. {"limit":100}' value='${esc(S.mcpMap?.[r]?.args ? JSON.stringify(S.mcpMap[r].args) : '')}' style="width:200px"></span></div>`).join('')}<div style="display:flex;gap:6px;margin-top:8px"><button class="btn sm primary" id="cSaveMap">Save mapping → tangem-map.json</button><button class="btn sm cyan" id="cPull">Pull live snapshot</button></div>` })}
  </div>
  <div class="grid g-12">
    ${panel({ title: 'Tools', info: 'tools', sub: 'click to inspect schema', right: `<span class="chip">${tools.length}</span>`, body: tools.length ? tools.map((t) => `<div class="tool-item ${consoleSel === t.name ? 'on' : ''}" data-tool="${esc(t.name)}"><b>${esc(t.name)}</b><p>${esc((t.description || '').slice(0, 160))}</p></div>`).join('') : '<div class="empty"><b>Not connected</b>Connect to list the Tangem MCP tools.<br>Schemas are saved to logs/tools.json</div>' })}
    ${panel({ cls: 'purple', title: 'Run a tool', info: 'run-tool', sub: 'read tools run directly · request tools need confirmation', body: consoleSel ? (() => { const t = tools.find((x) => x.name === consoleSel); return `<div class="kv"><label>Tool</label><span class="cyan">${esc(t.name)}</span></div><div class="m-l" style="margin:6px 0 4px">Input schema</div><pre class="code" style="max-height:180px">${esc(JSON.stringify(t.inputSchema, null, 2))}</pre><div class="m-l" style="margin:8px 0 4px">Arguments</div><textarea id="cArgs" style="min-height:80px">{}</textarea><div style="margin-top:8px"><button class="btn sm primary" id="cRun">Run</button></div><pre class="code" id="cOut" style="margin-top:8px">—</pre>`; })() : '<div class="empty">Select a tool on the left</div>' })}
  </div>
  ${panel({ title: 'Connection log', info: 'mcp-status', sub: 'mcp-remote / OAuth output', body: `<pre class="code" style="max-height:220px">${esc((m.log || []).join('\n') || '—')}</pre>` })}`;
  $('#cConnect', el).onclick = () => openConnect();
  $('#cDisc', el).onclick = async () => { S.mcp = await api('/api/live/disconnect', { method: 'POST' }); renderConsole(); updateMcpBtn(); };
  $('#cImport', el).onclick = openImport;
  $('#cPull', el).onclick = () => setMode('live');
  $('#cSaveMap', el).onclick = async () => {
    const map = {}; for (const r of roles) { const tool = $(`[data-role=${r}]`, el).value; const a = $(`[data-rargs=${r}]`, el).value.trim(); if (tool || a) { map[r] = {}; if (tool) map[r].tool = tool; if (a) { try { map[r].args = JSON.parse(a); } catch { return toast(`Args for ${r} are not valid JSON`); } } } }
    await api('/api/live/map', { method: 'POST', body: map }); toast('Mapping saved to tangem-map.json'); pollStatus();
  };
  $$('[data-tool]', el).forEach((d) => (d.onclick = () => { consoleSel = d.dataset.tool; renderConsole(); }));
  const run = $('#cRun', el); if (run) run.onclick = async () => {
    if (/intent_create|send_transaction/.test(consoleSel || '')) {
      $('#cOut').textContent = 'This tool creates a Tangem app request. Use Review Request on Rebalance (swaps) or Send on Holdings (transfers) so the arguments are schema-valid. The console will not send an intent from here.';
      return;
    }
    let args; try { args = JSON.parse($('#cArgs').value || '{}'); } catch { return toast('Args must be JSON'); }
    $('#cOut').textContent = 'Running…';
    try { const r = await api('/api/live/call', { method: 'POST', body: { name: consoleSel, args } }); $('#cOut').textContent = JSON.stringify(r.parsed, null, 2); if (r.result?.isError) { const msg = (r.result.content || []).map((c) => c.text).filter(Boolean).join('\n'); $('#cOut').textContent = 'Error: ' + (msg || JSON.stringify(r.parsed, null, 2)); } }
    catch (e) { $('#cOut').textContent = 'Error: ' + ((e.body && e.body.error) || e.message); }
  };
}

// ── connect / import modals ─────────────────────────────────────────────────
function openModal(html) { $('#modal').innerHTML = html; $('#modalBg').classList.add('show'); $$('[data-close]', $('#modal')).forEach((b) => (b.onclick = closeModal)); }
function closeModal() { stopStatusPoll(); $('#modalBg').classList.remove('show'); }
$('#modalBg').onclick = (e) => { if (e.target.id === 'modalBg') closeModal(); };
function openConnect() {
  openModal(`<h2>Connect Tangem MCP</h2><div class="sub">LIVE mode · ${esc(S.mcp.mcpUrl || 'https://mcp.tangem.org/mcp')}</div>
    <p>1. Click <b>Connect</b>. A Tangem page with a <b>QR code</b> opens in your browser (valid 5 minutes).<br>2. Scan it with the Tangem app (v6.8+), choose your wallet, tap <b>Connect</b> and allow notifications.<br>3. Come back here — the dashboard switches to your real wallet.</p>
    <div class="kv"><label>Transport</label><select id="mTransport"><option value="direct">Direct OAuth (CIMD + PKCE) — recommended</option><option value="remote">mcp-remote (Claude Desktop style)</option></select></div>
    <div class="kv"><label>Client id</label><span class="${S.mcp.clientConfig ? 'up' : 'amber'}">${esc(S.mcp.clientConfig || 'not configured — see README “Live sign-in”')}</span></div>
    <div id="mStatus" class="note" style="margin-top:10px"></div>
    <div class="row"><button class="btn" data-close>Close</button><button class="btn gold" id="mImport">Import JSON instead</button><button class="btn primary" id="mGo">Connect</button></div>`);
  $('#mImport').onclick = openImport;
  $('#mGo').onclick = async () => { $('#mGo').disabled = true; try { S.mcp = await api('/api/live/connect', { method: 'POST', body: { transport: $('#mTransport').value } }); } catch (e) { toast(e.message); } watchConnect(); };
  watchConnect(true);
}
let _watch;
function watchConnect(once) {
  clearInterval(_watch);
  const tick = async () => {
    await pollStatus(); const m = S.mcp, box = $('#mStatus'); if (!box) return clearInterval(_watch);
    if (m.status === 'awaiting-auth' && m.authUrl && !m.autoOpened && watchConnect._opened !== m.authUrl) { watchConnect._opened = m.authUrl; window.open(m.authUrl, '_blank', 'noopener'); }
    box.innerHTML = `<span class="dot ${m.status === 'connected' ? 'ok' : m.status === 'error' ? 'bad' : 'wait'}"></span> <b>${esc(m.status === 'awaiting-auth' ? 'waiting for you to scan the QR in the Tangem app' : m.status)}</b>${m.authUrl ? `<p><a href="${esc(m.authUrl)}" target="_blank" rel="noopener" class="btn primary">Open Tangem QR page ↗</a></p>` : ''}${m.error ? `<br><span class="down">${esc(m.error)}</span>` : ''}${m.errorCode === 'NO_CLIENT_ID' ? `<div class="keynote"><b>One-time setup needed</b>Tangem only accepts clients identified by a public <code>client-metadata.json</code> URL (CIMD). Host <code>cimd/client-metadata.json</code> (README → Live sign-in) and restart with <code>TANGEM_CLIENT_METADATA_URL=…</code>. Meanwhile use <strong>Import JSON</strong>.</div>` : ''}<pre class="code" style="max-height:120px;margin-top:6px">${esc((m.log || []).slice(-6).join('\n'))}</pre>`;
    if (m.status === 'connected') { clearInterval(_watch); closeModal(); toast(`Connected · ${m.tools.length} tools`); setMode('live'); }
    if (m.status === 'error') clearInterval(_watch);
  };
  tick(); if (!once) _watch = setInterval(tick, 1500);
}
function openImport() {
  openModal(`<h2>Import wallet JSON</h2><div class="sub">fallback if live connect fails</div>
    <p>Connect Tangem MCP in Claude Desktop / ChatGPT, ask: <i>"Return my Tangem balances and recent activity as raw JSON"</i>, and paste the result. It runs through the same adapter as LIVE mode.</p>
    <textarea id="impTxt" placeholder='{"balances": [...], "activity": [...]}'></textarea>
    <div class="row"><button class="btn" data-close>Cancel</button><button class="btn primary" id="impGo">Import</button></div>`);
  $('#impGo').onclick = async () => { let j; try { j = JSON.parse($('#impTxt').value); } catch { return toast('Not valid JSON'); } try { await api('/api/import', { method: 'POST', body: j }); closeModal(); setMode('import'); } catch (e) { toast(e.message); } };
}

// ── shell: header, ticker, chips, tabs, mode ────────────────────────────────
function emptyState() {
  if (S.mode === 'live' && S.mcp?.status === 'connected') return `<div class="panel core"><div class="empty" style="padding:60px"><b>No balances to show</b>The Tangem MCP is connected, but this snapshot has no amounts yet.<br>Refresh, or check the MCP console.</div></div>`;
  if (S.mode === 'live') return `<div class="panel core"><div class="empty" style="padding:60px"><b>Connect your Tangem wallet</b>LIVE mode reads your real balances through the Tangem MCP.<br>Every transaction still needs your card.<br><br><button class="btn primary" onclick="window.__connect()">Connect Tangem MCP</button> <button class="btn" onclick="window.__mode('demo')">Back to demo</button></div></div>`;
  return '<div class="loading"><span class="spin" style="border-color:rgba(255,255,255,.2);border-top-color:var(--cyan)"></span> Loading wallet…</div>';
}
window.__connect = () => openConnect(); window.__mode = (m) => setMode(m);

function toneStat(el, up, down, mode) {
  if (!el) return;
  el.classList.toggle('up', !!up);
  el.classList.toggle('down', !!down);
  if (mode) {
    el.classList.remove('ok', 'warn', 'bad');
    if (mode !== 'none') el.classList.add(mode);
  }
}
function renderShell() {
  $('#modeToggle').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === (S.mode === 'import' ? 'live' : S.mode)));
  updateMcpBtn();
  if (S.assets.length) countUp($('#hsTotal'), S.total, (v) => usd(v, 0));
  else { $('#hsTotal').textContent = '—'; countUpPrev.hsTotal = undefined; }
  $('#hs24').innerHTML = S.assets.length ? `<span class="${cls(S.ch24)}">${pct(S.ch24)}</span>` : '—';
  $('#hs7').innerHTML = S.assets.length ? `<span class="${cls(S.ch7)}">${pct(S.ch7)}</span>` : '—';
  if (S.health) countUp($('#hsHealth'), S.health.score, (v) => `${Math.round(v)}/100`);
  else { $('#hsHealth').textContent = '—'; countUpPrev.hsHealth = undefined; }
  toneStat($('#hstat24'), S.assets.length && S.ch24 > 0, S.assets.length && S.ch24 < 0);
  toneStat($('#hstat7'), S.assets.length && S.ch7 > 0, S.assets.length && S.ch7 < 0);
  const sc = S.health ? (S.health.score >= 80 ? 'ok' : S.health.score >= 60 ? 'warn' : 'bad') : 'none';
  toneStat($('#hstatHealth'), false, false, sc);
  if ($('#hsHealth')) $('#hsHealth').className = 'hs-v ' + (sc === 'ok' ? 'up' : sc === 'warn' ? 'amber' : sc === 'bad' ? 'down' : 'cyan');
  const spark7 = portfolioSpark(168);
  const spark24 = portfolioSpark(24);
  const setSpark = (id, pts, color) => { const el = $(id); if (el) el.innerHTML = pts ? sparkSvg(pts, 72, 22, color) : ''; };
  setSpark('#hsSparkTotal', spark7, 'var(--gold)');
  setSpark('#hsSpark24', spark24, 'auto');
  setSpark('#hsSpark7', spark7, 'auto');
  const n = (S.alerts || []).filter((a) => a.sev !== 'low').length; const b = $('#alertBadge'); b.textContent = n; b.classList.toggle('show', n > 0);
  const t = S.assets.filter((a) => a.priceUsd && a.verified !== false).reduce((m, a) => (m[a.symbol] ? m : { ...m, [a.symbol]: a }), {});
  const items = Object.values(t).map((a) => `<span data-sym="${esc(a.symbol)}">${esc(a.symbol)} <b>${usd(a.priceUsd)}</b> <span class="${cls(a.ch24)}">${pct(a.ch24)}</span></span>`).join('');
  const track = $('#ticker');
  const sig = Object.keys(t).sort().join(',');
  const html = items ? items + items : '<span>TANGEM MCP · WALLET COMMAND</span>';
  if (track.dataset.sig === sig && items) {
    for (const node of track.querySelectorAll(':scope > span[data-sym]')) {
      const a = t[node.dataset.sym]; if (!a) continue;
      const b = node.querySelector('b'); if (b) b.textContent = usd(a.priceUsd);
      const c = node.querySelector('span'); if (c) { c.className = cls(a.ch24); c.textContent = pct(a.ch24); }
    }
  } else { track.innerHTML = html; track.dataset.sig = sig; }
  paintPriceAge();
  const chips = [];
  if (S.snap?.sample) chips.push('<span class="sess-chip sample">◆ Demo · sample data</span>');
  else if (S.mode === 'import') chips.push('<span class="sess-chip cyan"><span class="dot c"></span>Imported JSON</span>');
  else if (S.snap) chips.push('<span class="sess-chip green"><span class="dot ok" style="animation:none"></span>Live · Tangem MCP</span>');
  if (S.mcp.mock && S.mode === 'live') chips.push('<span class="sess-chip red"><span class="dot bad"></span>MOCK MCP · rehearsal data</span>');
  const liveSrc = S.priceSource === 'coingecko' || S.priceSource === 'binance';
  chips.push(`<span class="sess-chip ${liveSrc ? 'cyan' : 'gold'}"><span class="dot ${liveSrc ? 'c' : 'g'}"></span>${esc(priceAgeText())}</span>`);
  if (S.snap) {
    chips.push(`<span class="sess-chip purple"><span class="dot" style="background:var(--purple);box-shadow:0 0 8px var(--purple)"></span>${esc(S.snap.wallet?.name || 'Wallet')}</span>`);
    chips.push(`<span class="sess-chip amber"><span class="dot wait" style="animation:none"></span>Updated ${fmtTime(S.snap.fetchedAt)}</span>`);
  }
  chips.push('<span class="sess-chip green"><span class="dot ok" style="animation:none"></span>Read-only · transfers & swaps need your card</span>');
  (S.snap?.errors || []).forEach((e) => chips.push(`<span class="sess-chip red" title="${esc(e)}"><span class="dot bad"></span>MCP: ${esc(e.slice(0, 60))}</span>`));
  $('#chipsRow').innerHTML = chips.join('');
  const footMode = S.snap?.sample ? '<span class="fc sample">Sample data</span>' : S.mode === 'import' ? '<span class="fc cyan">Imported</span>' : '<span class="fc green">Live wallet</span>';
  $('#foot').innerHTML = ['<span class="fc gold">#TangemBuild</span>', '<span class="fc cyan">Tangem Build · MCP Workshop</span>', '<span class="fc purple">Health · Tax · Rebalance · Guardian · Yield</span>', footMode, '<span class="fc green">No keys shared · approve on card</span>'].join('');
}
function updateMcpBtn() {
  const m = S.mcp || {};
  const st = m.status || 'disconnected';
  const btn = $('#mcpBtn');
  const liveBtn = $('#modeToggle')?.querySelector('[data-mode="live"]');
  if (btn) btn.classList.remove('is-hot', 'is-wait', 'is-err', 'is-off');
  $('#modeToggle')?.classList.toggle('mcp-hot', st === 'connected');
  if (liveBtn) liveBtn.classList.toggle('hot', st === 'connected');
  if (st === 'connected') {
    if (btn) { btn.classList.add('is-hot'); btn.title = `Wallet connected · ${m.tools?.length || 0} MCP tools`; }
    if ($('#mcpDot')) $('#mcpDot').className = 'dot ok';
    if ($('#mcpLabel')) $('#mcpLabel').textContent = 'Wallet connected · HOT';
  } else if (st === 'awaiting-auth' || st === 'connecting' || st === 'authorizing') {
    if (btn) { btn.classList.add('is-wait'); btn.title = 'Waiting for the Tangem app'; }
    if ($('#mcpDot')) $('#mcpDot').className = 'dot wait';
    if ($('#mcpLabel')) $('#mcpLabel').textContent = st === 'awaiting-auth' ? 'Scan QR…' : 'Connecting…';
  } else if (st === 'error') {
    if (btn) { btn.classList.add('is-err'); btn.title = m.error || 'MCP error'; }
    if ($('#mcpDot')) $('#mcpDot').className = 'dot bad';
    if ($('#mcpLabel')) $('#mcpLabel').textContent = 'MCP error';
  } else {
    if (btn) { btn.classList.add('is-off'); btn.title = 'Connect the Tangem MCP'; }
    if ($('#mcpDot')) $('#mcpDot').className = 'dot';
    if ($('#mcpLabel')) $('#mcpLabel').textContent = 'Connect MCP';
  }
}

async function pollStatus() { try { const s = await api('/api/live/status'); S.mcp = s; S.mcpRoles = s.roles; S.mcpMap = s.map; updateMcpBtn(); } catch {} }
window.pollStatus = pollStatus;
window.updateMcpBtn = updateMcpBtn;

function renderAll() { renderShell(); renderHealth(); renderActivity(); renderRebalance(); renderGuardian(); renderYield(); renderAgent(); if (S.tab === 'console') renderConsole(); pushAgentContext(); }
function recompute() { enrich(); renderAll(); }

async function load() {
  try {
    S.snap = await api(`/api/snapshot?mode=${S.mode}`);
  } catch (e) {
    S.snap = null; S.assets = []; S.alerts = []; S.health = null;
    if (e.status === 409) { renderAll(); return; }
    toast(e.message); renderAll(); return;
  }
  const syms = priceSyms();
  const pr = await api(`/api/prices?symbols=${syms.join(',')}`).catch(() => ({ prices: {}, source: 'unavailable' }));
  S.prices = pr.prices; S.priceSource = pr.source; S.pricesAt = pr.at ? Date.parse(pr.at) : Date.now();
  enrich();
  ensureTargets();
  await Promise.all([loadYields(), loadExpressPairs()]);
  renderAll();
  fillMissingFees().catch(() => {});
}
async function fillMissingFees() {
  const rows = mergedActivity().filter((t) => t.payinHash && t.feeUsd == null);
  if (!rows.length) return;
  let changed = false;
  for (const t of rows) {
    try {
      const f = await api('/api/fees/lookup', {
        method: 'POST',
        body: {
          payinHash: t.payinHash,
          fromAmount: t.amount,
          toAmount: t.toAmount,
          fromSymbol: t.asset,
          toSymbol: t.toAsset,
          fromChain: t.fromChain || t.chain,
          toChain: t.toChain,
          time: t.time,
        },
      });
      if (!f || f.feeUsd == null) continue;
      t.fee = f.fee;
      t.feeUsd = f.feeUsd;
      t.spreadUsd = f.spreadUsd;
      t.feeNote = f.feeNote;
      t.feeBreakdown = f.feeBreakdown;
      t.feeAsset = f.feeAsset;
      changed = true;
    } catch {}
  }
  if (changed) renderActivity();
}
async function setMode(m) {
  S.mode = m; localStorage.setItem('twc.mode', m === 'import' ? 'demo' : m);
  if (m === 'live') { await pollStatus(); if (S.mcp.status !== 'connected') { S.snap = null; S.assets = []; S.alerts = []; S.health = null; renderAll(); if (S.mcp.status === 'disconnected' || S.mcp.status === 'error') openConnect(); return; } }
  toast(m === 'demo' ? 'DEMO mode · sample wallet' : m === 'live' ? 'LIVE mode · reading your Tangem wallet' : 'Imported data');
  await load();
}
function setTab(t) { S.tab = t; $$('#tabs button').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }); $$('.tab').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + t)); if (t === 'console') { pollStatus().then(renderConsole); } if (t === 'agent') { AG.unseen = 0; agentPoll(); } history.replaceState(null, '', `#${t}`); }

$$('#tabs button').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
$$('#modeToggle button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
$('#mcpBtn').onclick = () => (S.mcp.status === 'connected' ? setTab('console') : openConnect());
$('#refreshBtn').onclick = () => load().then(() => toast('Refreshed'));
$('#enterBtn').onclick = () => $('#splash').classList.add('go');
try { $('#clockZone').textContent = new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value || 'Local'; } catch {}
setInterval(() => { $('#clock').textContent = new Date().toLocaleTimeString('en-GB'); paintPriceAge(); }, 1000);
setInterval(() => { if (S.mcp.status !== 'connected' && S.mcp.status !== 'disconnected') pollStatus(); }, 4000);
setInterval(() => { refreshPrices().catch(() => {}); }, 60_000);

// boot
const qs = new URLSearchParams(location.search);
if (qs.has('nosplash')) $('#splash').classList.add('go');
const hashTab = location.hash.slice(1); if (hashTab && $(`#tab-${hashTab}`)) setTab(hashTab);
await pollStatus();
await setMode(qs.get('mode') || localStorage.getItem('twc.mode') || 'demo');
agentPoll();
