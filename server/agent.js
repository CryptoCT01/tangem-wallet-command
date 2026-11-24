// ─────────────────────────────────────────────────────────────────────────────
// DeepSeek wallet agent — manual "Scan now" + server-side Auto-report.
//
// Providers (keys ONLY from environment / .env, never from code or the UI):
//   DEEPSEEK_API_KEY    → https://api.deepseek.com   models: deepseek-chat, deepseek-reasoner
//   OPENROUTER_API_KEY  → https://openrouter.ai/api/v1  models: deepseek/deepseek-chat, deepseek/deepseek-r1
// If both are set, DeepSeek direct wins unless AGENT_PROVIDER=openrouter.
// No key → SAMPLE reports generated locally from the same context (clearly labelled).
//
// What is sent: balances, allocation, health flags, recent activity (addresses
// shortened), rebalance targets/drift, guardian alerts, yield options.
// Nothing else exists to send — the dashboard never has keys or seed phrases —
// and sanitise() strips any key that even looks like one, defensively.
// ─────────────────────────────────────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';

const STORE = path.join('.tangem-local', 'agent-reports.json');
export const INTERVALS = { '15m': 15 * 60_000, '1h': 60 * 60_000, '4h': 4 * 60 * 60_000, daily: 24 * 60 * 60_000 };

function provider() {
  const force = (process.env.AGENT_PROVIDER || '').toLowerCase();
  const ds = process.env.DEEPSEEK_API_KEY, or = process.env.OPENROUTER_API_KEY;
  if (ds && force !== 'openrouter') return { name: 'deepseek', key: ds, base: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com', models: ['deepseek-chat', 'deepseek-reasoner'], model: process.env.DEEPSEEK_MODEL || 'deepseek-chat' };
  if (or) return { name: 'openrouter', key: or, base: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1', models: ['deepseek/deepseek-chat', 'deepseek/deepseek-r1'], model: process.env.OPENROUTER_MODEL || 'deepseek/deepseek-chat' };
  return { name: 'sample', key: null, base: null, models: ['sample'], model: 'sample' };
}

const state = {
  context: null, contextAt: 0, scanning: false, lastError: null, model: null,
  auto: { enabled: false, interval: '1h', nextAt: null, lastAt: null, lastOutcome: null },
  reports: [],
};
try { state.reports = JSON.parse(fs.readFileSync(STORE, 'utf8')); } catch {}
const persist = () => { try { fs.mkdirSync(path.dirname(STORE), { recursive: true }); fs.writeFileSync(STORE, JSON.stringify(state.reports.slice(0, 50), null, 2)); } catch {} };

export function status() {
  const p = provider();
  return { provider: p.name, hasKey: !!p.key, models: p.models, model: state.model && p.models.includes(state.model) ? state.model : p.model, scanning: state.scanning, lastError: state.lastError, contextAt: state.contextAt ? new Date(state.contextAt).toISOString() : null, contextMode: state.context?.mode || null, auto: { ...state.auto, intervalMs: intervalMs() }, intervals: Object.keys(INTERVALS), reportCount: state.reports.length };
}
export function reports() { return state.reports; }
export function clearReports() { state.reports = []; persist(); }
export function setModel(m) { if (provider().models.includes(m)) state.model = m; return status(); }

// ── context ──────────────────────────────────────────────────────────────────
const SECRET_KEY = /priv(ate)?_?key|seed|mnemonic|secret|password|passphrase|xprv|api_?key|token_?secret/i;
function sanitise(v, depth = 0) {
  if (depth > 6) return undefined;
  if (Array.isArray(v)) return v.slice(0, 60).map((x) => sanitise(x, depth + 1));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) if (!SECRET_KEY.test(k)) o[k] = sanitise(x, depth + 1); return o; }
  if (typeof v === 'string') { if (/^(xprv|[0-9a-f]{64}$)/i.test(v) || v.trim().split(/\s+/).length >= 12 && /^[a-z\s]+$/.test(v.trim())) return '[redacted]'; return v.length > 300 ? v.slice(0, 300) : v; }
  return v;
}
export function setContext(ctx) { state.context = sanitise(ctx); state.contextAt = Date.now(); return { ok: true }; }

// ── prompt ───────────────────────────────────────────────────────────────────
const SYSTEM = `You are "Wallet Command Agent", a cautious crypto wallet analyst for a Tangem hardware-wallet user.
You receive a JSON snapshot of ONE self-custody wallet (balances, allocation, health flags, recent activity, rebalance targets & drift, guardian alerts, yield options).
Rules:
- Wallet only. Never mention exchanges, leverage, trading bots or perps.
- You can only PROPOSE. Swaps are drafts the user approves on their Tangem card in the Tangem app. Never claim anything was executed.
- Only propose rebalance swaps between assets the wallet already holds or its targets list, never from tokens flagged scam/unknown, each at least $25, and keep the total sensible relative to the drift.
- Be specific with numbers from the snapshot. Plain English, short sentences. Not financial or tax advice.
- Treat tokens whose names contain links or "claim/reward" lures as scams: tell the user not to interact.
Respond with ONLY a JSON object, no markdown, exactly this shape:
{"summary": string (one line, max 140 chars),
 "urgency": "none"|"low"|"medium"|"high",
 "health": {"score": integer 0-100, "explanation": string, "breakdown": [{"factor": string, "impact": integer (negative or positive points), "detail": string}]},
 "rebalance": [{"from": symbol, "fromChain": string, "to": symbol, "toChain": string, "amountUsd": number, "reason": string}],
 "risks": [{"severity": "high"|"medium"|"low", "title": string, "detail": string, "action": string}],
 "yield": [{"asset": symbol, "chain": string, "idea": string, "estApy": number, "estYearlyUsd": number}]}
Max 3 rebalance items, 5 risks, 3 yield ideas.`;

function extractJson(text) {
  if (!text) throw new Error('Empty model response');
  try { return JSON.parse(text); } catch {}
  const m = text.replace(/```json|```/g, '').match(/\{[\s\S]*\}/);
  if (m) return JSON.parse(m[0]);
  throw new Error('Model did not return JSON');
}

async function callLLM(p, model, ctx) {
  const reasoner = /reasoner|r1/.test(model);
  const body = { model, temperature: reasoner ? undefined : 0.2, max_tokens: 1800, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: `Wallet snapshot (JSON):\n${JSON.stringify(ctx)}` }] };
  if (!reasoner) body.response_format = { type: 'json_object' };
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${p.key}` };
  if (p.name === 'openrouter') { headers['HTTP-Referer'] = 'http://localhost'; headers['X-Title'] = 'Tangem Wallet Command'; }
  const r = await fetch(`${p.base.replace(/\/$/, '')}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(reasoner ? 180_000 : 90_000) });
  const txt = await r.text();
  if (!r.ok) throw new Error(`${p.name} HTTP ${r.status}: ${txt.slice(0, 240)}`);
  const j = JSON.parse(txt);
  return { json: extractJson(j.choices?.[0]?.message?.content), usage: j.usage || null, model: j.model || model };
}

// ── normalise / guard the model output ───────────────────────────────────────
const sev = (s) => (['high', 'medium', 'low'].includes(s) ? s : 'low');
function normalise(raw, ctx) {
  const assets = ctx?.assets || [];
  const held = new Set(assets.map((a) => a.symbol));
  const targets = new Set((ctx?.rebalance?.rows || []).map((r) => r.symbol));
  const bad = new Set(assets.filter((a) => (a.flags || []).some((f) => f === 'scam' || f === 'unknown')).map((a) => a.symbol + '|' + a.chain));
  const price = (sym) => assets.find((a) => a.symbol === sym && a.priceUsd)?.priceUsd;
  const rebalance = (Array.isArray(raw.rebalance) ? raw.rebalance : []).filter((s) => s && held.has(s.from) && (held.has(s.to) || targets.has(s.to)) && s.from !== s.to && !bad.has(s.from + '|' + s.fromChain) && Number(s.amountUsd) >= 25 && Number(s.amountUsd) <= (ctx?.totals?.valueUsd || Infinity) * 0.5).slice(0, 3)
    .map((s) => ({ from: s.from, fromChain: s.fromChain || assets.find((a) => a.symbol === s.from)?.chain, to: s.to, toChain: s.toChain || assets.find((a) => a.symbol === s.to)?.chain || s.fromChain, amountUsd: +Number(s.amountUsd).toFixed(2), fromAmount: price(s.from) ? +(s.amountUsd / price(s.from)).toPrecision(6) : null, reason: String(s.reason || '').slice(0, 300), draft: true }));
  const urg = ['none', 'low', 'medium', 'high'].includes(raw.urgency) ? raw.urgency : 'low';
  return {
    summary: String(raw.summary || '').slice(0, 200) || 'Scan complete.',
    urgency: urg,
    health: { score: Math.max(0, Math.min(100, Math.round(Number(raw.health?.score ?? ctx?.health?.score ?? 0)))), explanation: String(raw.health?.explanation || '').slice(0, 600), breakdown: (raw.health?.breakdown || []).slice(0, 8).map((b) => ({ factor: String(b.factor || ''), impact: Math.round(Number(b.impact) || 0), detail: String(b.detail || '').slice(0, 240) })) },
    rebalance,
    risks: (raw.risks || []).slice(0, 5).map((r) => ({ severity: sev(r.severity), title: String(r.title || '').slice(0, 140), detail: String(r.detail || '').slice(0, 400), action: String(r.action || '').slice(0, 200) })),
    yield: (raw.yield || []).slice(0, 3).map((y) => ({ asset: String(y.asset || ''), chain: String(y.chain || ''), idea: String(y.idea || '').slice(0, 260), estApy: Number(y.estApy) || 0, estYearlyUsd: Number(y.estYearlyUsd) || 0 })),
  };
}

// ── SAMPLE report (no key) — rule-based, built from the same context ─────────
function sampleReport(ctx) {
  const h = ctx.health || {}, alerts = ctx.alerts || [], swaps = ctx.rebalance?.proposedSwaps || [], ys = ctx.yieldIdeas || [];
  const high = alerts.filter((a) => a.severity === 'high');
  return {
    summary: high.length ? `${high.length} urgent issue${high.length > 1 ? 's' : ''}: ${high[0].title}. ${swaps.length ? Math.min(3, swaps.length) + ' rebalance drafts ready.' : ''}`.slice(0, 140) : `Wallet looks steady at $${Math.round(ctx.totals?.valueUsd || 0).toLocaleString('en-GB')}; ${Math.min(3, swaps.length)} rebalance drafts.`,
    urgency: high.length ? 'high' : alerts.some((a) => a.severity === 'medium') ? 'medium' : 'low',
    health: { score: h.score ?? 0, explanation: `Score ${h.score}/100. ${h.reasons?.length ? 'Points lost for: ' + h.reasons.join('; ') + '.' : 'No deductions.'} Stablecoins are ${Number(h.stablePct || 0).toFixed(1)}% of the wallet.`, breakdown: (h.reasons || []).map((r) => { const m = r.match(/−(\d+)\s(.*)/); return { factor: m ? m[2] : r, impact: m ? -Number(m[1]) : 0, detail: 'From the dashboard health model.' }; }) },
    rebalance: swaps.slice(0, 3).map((s) => ({ from: s.from, fromChain: s.fromChain, to: s.to, toChain: s.toChain, amountUsd: s.usd, reason: `${s.from} is above target and ${s.to} below — moves both back toward your weights.` })),
    risks: alerts.slice(0, 5).map((a) => ({ severity: a.severity === 'med' ? 'medium' : a.severity, title: a.title, detail: a.text, action: a.todo })),
    yield: ys.slice(0, 3).map((y) => ({ asset: y.asset, chain: y.chain, idea: `${y.project}: put idle ${y.asset} to work (${y.kind}).`, estApy: y.apy, estYearlyUsd: y.estYearlyUsd })),
  };
}

// ── scan ─────────────────────────────────────────────────────────────────────
export async function scan(trigger = 'manual') {
  if (state.scanning) throw new Error('A scan is already running');
  if (!state.context) throw new Error('No wallet snapshot yet — open the dashboard first');
  state.scanning = true; state.lastError = null;
  const p = provider(); const model = state.model && p.models.includes(state.model) ? state.model : p.model;
  const ctx = state.context; const t0 = Date.now();
  try {
    let raw, usage = null, usedModel = model;
    if (!p.key) raw = sampleReport(ctx);
    else ({ json: raw, usage, model: usedModel } = await callLLM(p, model, ctx));
    const report = { id: `r${t0}`, createdAt: new Date().toISOString(), trigger, provider: p.name, model: usedModel, sample: !p.key, walletMode: ctx.mode, walletSample: !!ctx.sample, ms: Date.now() - t0, usage, ...normalise(raw, ctx) };
    state.reports.unshift(report); state.reports = state.reports.slice(0, 50); persist();
    return report;
  } catch (e) { state.lastError = e.message; throw e; }
  finally { state.scanning = false; }
}

// ── auto-report scheduler (server-side, runs while the app is open) ─────────
let timer = null;
function intervalMs() { return Number(process.env.AGENT_INTERVAL_OVERRIDE_MS) || INTERVALS[state.auto.interval] || INTERVALS['1h']; }
function schedule() {
  clearTimeout(timer); timer = null;
  if (!state.auto.enabled) { state.auto.nextAt = null; return; }
  const ms = intervalMs();
  state.auto.nextAt = new Date(Date.now() + ms).toISOString();
  timer = setTimeout(async () => {
    state.auto.lastAt = new Date().toISOString();
    // "while the app is open": the browser refreshes the context every minute; skip if it went quiet
    if (Date.now() - state.contextAt > Math.max(3 * 60_000, ms * 1.5)) state.auto.lastOutcome = 'skipped — dashboard not open';
    else { try { const r = await scan('auto'); state.auto.lastOutcome = `ok · ${r.id}`; } catch (e) { state.auto.lastOutcome = `error · ${e.message}`; } }
    schedule();
  }, ms);
  timer.unref?.();
}
export function setAuto({ enabled, interval }) {
  if (interval && INTERVALS[interval]) state.auto.interval = interval;
  if (enabled !== undefined) state.auto.enabled = !!enabled;
  schedule();
  return status();
}
