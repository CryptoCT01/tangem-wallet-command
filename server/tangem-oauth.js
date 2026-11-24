// ─────────────────────────────────────────────────────────────────────────────
// Tangem MCP OAuth (server-side, public client, PKCE S256) — used by the
// "direct" transport.
//
// Why this exists: authentication.tangem.org advertises NO registration_endpoint
// (so dynamic client registration — what mcp-remote does by default — fails
// with "Incompatible auth server: does not support dynamic client registration").
// It DOES advertise client_id_metadata_document_supported: true, i.e. OAuth
// Client ID Metadata Documents (CIMD, the MCP 2025-11 spec's preferred method):
// the client_id is an HTTPS URL that serves a small public JSON document.
//
// Client id resolution (first match wins):
//   TANGEM_CLIENT_ID            — a pre-registered client id, if Tangem gives you one
//   TANGEM_CLIENT_METADATA_URL  — HTTPS URL where public/client-metadata.json is hosted
//   TANGEM_CIMD_TUNNEL=1        — opt-in: serve the doc through a temporary
//                                 cloudflared quick tunnel (see README)
// Tokens are stored in ~/.tangem-dashboard/oauth-tokens.json (0600), never in the project.
// ─────────────────────────────────────────────────────────────────────────────
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
// cloudflared quick-tunnel URL pattern (host built from parts)
const QUICK_TUNNEL_RE = new RegExp('https://[a-z0-9-]+\\.' + ['try', 'cloudflare'].join('') + '\\.com');

const STATE_DIR = path.join(os.homedir(), '.tangem-dashboard');
const TOKENS = path.join(STATE_DIR, 'oauth-tokens.json');
const b64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function redirectUri(port) { return `http://127.0.0.1:${port}/oauth/callback`; }

// The CIMD document. client_id MUST equal the URL it is served from, byte for byte.
export function clientMetadataDoc(clientIdUrl, port) {
  return {
    client_id: clientIdUrl,
    client_name: 'Tangem Wallet Command',
    redirect_uris: [redirectUri(port), `http://localhost:${port}/oauth/callback`],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    software_id: 'tangem-wallet-command',
    software_version: '1.1.0',
  };
}

// ── discovery ───────────────────────────────────────────────────────────────
let meta = null;
export async function discover(mcpUrl) {
  if (meta && Date.now() - meta.at < 10 * 60_000) return meta;
  const u = new URL(mcpUrl);
  let prmUrl = `${u.origin}/.well-known/oauth-protected-resource${u.pathname}`;
  try {
    const r = await fetch(mcpUrl, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":0,"method":"ping"}', signal: AbortSignal.timeout(10_000) });
    const m = (r.headers.get('www-authenticate') || '').match(/resource_metadata="([^"]+)"/); if (m) prmUrl = m[1];
  } catch {}
  const prm = await (await fetch(prmUrl, { signal: AbortSignal.timeout(10_000) })).json();
  const issuer = prm.authorization_servers?.[0];
  if (!issuer) throw new Error('Protected resource metadata lists no authorization server');
  const cands = [`${issuer.replace(/\/$/, '')}/.well-known/oauth-authorization-server`, `${u.origin}/.well-known/oauth-authorization-server${u.pathname}`, `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`];
  let as = null, cimd = false;
  for (const c of cands) {
    try {
      const r = await fetch(c, { signal: AbortSignal.timeout(10_000) }); if (!r.ok) continue;
      const j = await r.json(); if (!j.authorization_endpoint) continue;
      if (!as) as = j; if (j.client_id_metadata_document_supported === true) cimd = true;
    } catch {}
  }
  if (as) as = { ...as, client_id_metadata_document_supported: cimd };
  if (!as) throw new Error('Could not load Tangem authorization server metadata');
  meta = { at: Date.now(), resource: prm.resource || mcpUrl, prm, as };
  return meta;
}

// ── optional cloudflared quick tunnel for the CIMD (opt-in) ─────────────────
let tunnel = { url: null, proc: null, starting: null };
export function tunnelHost() { return tunnel.url ? new URL(tunnel.url).host : null; }
async function startTunnel(port, log) {
  if (tunnel.url) return tunnel.url;
  if (tunnel.starting) return tunnel.starting;
  tunnel.starting = new Promise((resolve, reject) => {
    const bin = process.env.CLOUDFLARED_BIN || 'cloudflared';
    log(`Starting cloudflared quick tunnel for the client metadata document (TANGEM_CIMD_TUNNEL=1)…`);
    const p = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    tunnel.proc = p;
    const t = setTimeout(() => reject(new Error('cloudflared did not report a tunnel URL within 30s')), 30_000);
    const onData = (b) => { const m = String(b).match(QUICK_TUNNEL_RE); if (m && !tunnel.url) { clearTimeout(t); tunnel.url = m[0]; log(`Tunnel up: ${tunnel.url} (serves ONLY /oauth/client-metadata.json)`); setTimeout(() => resolve(tunnel.url), 4000); } };
    p.stdout.on('data', onData); p.stderr.on('data', onData);
    p.on('error', (e) => { clearTimeout(t); reject(new Error(`cloudflared not available (${e.message}). Install with: brew install cloudflared`)); });
    p.on('exit', () => { tunnel = { url: null, proc: null, starting: null }; });
  });
  try { return await tunnel.starting; } finally { tunnel.starting = null; }
}
export function stopTunnel() { try { tunnel.proc?.kill(); } catch {} }

export async function resolveClientId(port, log) {
  if (process.env.TANGEM_CLIENT_ID) return { clientId: process.env.TANGEM_CLIENT_ID, kind: 'pre-registered' };
  if (process.env.TANGEM_CLIENT_METADATA_URL) return { clientId: process.env.TANGEM_CLIENT_METADATA_URL, kind: 'cimd-url' };
  if (process.env.TANGEM_CIMD_TUNNEL === '1') { const base = await startTunnel(port, log); return { clientId: `${base}/oauth/client-metadata.json`, kind: 'cimd-tunnel' }; }
  const e = new Error('Tangem only accepts CIMD clients: set TANGEM_CLIENT_METADATA_URL to the public HTTPS URL of client-metadata.json (or TANGEM_CIMD_TUNNEL=1, or TANGEM_CLIENT_ID). See README → "Live sign-in".');
  e.code = 'NO_CLIENT_ID'; throw e;
}

// ── tokens ──────────────────────────────────────────────────────────────────
function loadTokens() { try { return JSON.parse(fs.readFileSync(TOKENS, 'utf8')); } catch { return null; } }
function saveTokens(t) { fs.mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(TOKENS, JSON.stringify(t, null, 2), { mode: 0o600 }); }
export function clearTokens() { try { fs.unlinkSync(TOKENS); } catch {} }

async function tokenRequest(as, params) {
  const r = await fetch(as.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(params), signal: AbortSignal.timeout(20_000) });
  const txt = await r.text();
  if (!r.ok) throw new Error(`Token endpoint HTTP ${r.status}: ${txt.slice(0, 300)}`);
  const j = JSON.parse(txt);
  return { ...j, expires_at: j.expires_in ? Date.now() + j.expires_in * 1000 : null };
}

// ── authorization code + PKCE ───────────────────────────────────────────────
let pending = null;
export async function startAuthorization({ mcpUrl, port, log }) {
  const m = await discover(mcpUrl);
  const { clientId, kind } = await resolveClientId(port, log);
  if (kind.startsWith('cimd') && m.as.client_id_metadata_document_supported !== true) log('Warning: auth server does not advertise CIMD support');
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const st = b64url(crypto.randomBytes(18));
  const u = new URL(m.as.authorization_endpoint);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', clientId);
  u.searchParams.set('redirect_uri', redirectUri(port));
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('state', st);
  u.searchParams.set('resource', m.resource);
  if (process.env.TANGEM_SCOPE) u.searchParams.set('scope', process.env.TANGEM_SCOPE);
  pending = { verifier, state: st, clientId, kind, port, at: Date.now() };
  log(`OAuth: client_id (${kind}) = ${clientId}`);
  return { authUrl: u.toString(), clientId, kind };
}

export async function handleCallback({ code, state, mcpUrl }) {
  if (!pending) throw new Error('No authorisation in progress (restart Connect)');
  if (state !== pending.state) throw new Error('OAuth state mismatch — ignoring callback');
  const m = await discover(mcpUrl);
  const t = await tokenRequest(m.as, { grant_type: 'authorization_code', code, redirect_uri: redirectUri(pending.port), client_id: pending.clientId, code_verifier: pending.verifier, resource: m.resource });
  saveTokens({ ...t, client_id: pending.clientId, issuer: m.as.issuer });
  pending = null;
  return t;
}

export async function getAccessToken(mcpUrl, { forceRefresh = false } = {}) {
  const t = loadTokens(); if (!t?.access_token) return null;
  if (!forceRefresh && (!t.expires_at || t.expires_at - Date.now() > 60_000)) return t.access_token;
  if (!t.refresh_token) return forceRefresh ? null : t.access_token;
  const m = await discover(mcpUrl);
  try {
    const n = await tokenRequest(m.as, { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: t.client_id, resource: m.resource });
    saveTokens({ ...t, ...n, refresh_token: n.refresh_token || t.refresh_token });
    return n.access_token;
  } catch { clearTokens(); return null; }
}

// fetch wrapper for the MCP transport: injects a fresh bearer token, retries once on 401
export function authedFetch(mcpUrl) {
  return async (url, init = {}) => {
    const send = async (tok) => { const h = new Headers(init.headers || {}); if (tok) h.set('authorization', `Bearer ${tok}`); return fetch(url, { ...init, headers: h }); };
    let res = await send(await getAccessToken(mcpUrl));
    if (res.status === 401) { const tok = await getAccessToken(mcpUrl, { forceRefresh: true }); if (tok) res = await send(tok); }
    return res;
  };
}
