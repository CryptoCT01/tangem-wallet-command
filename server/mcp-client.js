// ─────────────────────────────────────────────────────────────────────────────
// Tangem MCP connection manager (LIVE mode).
//
// Two ways to connect, both using the official MCP TypeScript SDK client:
//
//  1. "remote" (default) — spawns `mcp-remote https://mcp.tangem.org/mcp` as a
//     local stdio child, exactly the setup Tangem documents for Claude Desktop
//     on https://mcp.tangem.com/. mcp-remote runs the OAuth flow: it opens the
//     Tangem authorisation page (QR code) in your browser, you scan it with the
//     Tangem app, pick the wallet and tap Connect. Tokens are cached by
//     mcp-remote in ~/.mcp-auth (never in this project).
//
//  2. "direct" — SDK StreamableHTTPClientTransport + an OAuth provider in this
//     server (callback on http://localhost:<PORT>/oauth/callback). Use it if a
//     Tangem engineer gives you a client_id (TANGEM_CLIENT_ID) or a client
//     metadata document URL (TANGEM_CLIENT_METADATA_URL).
//
// No keys, tokens or secrets are stored in this repository.
// ─────────────────────────────────────────────────────────────────────────────
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import * as oauth from './tangem-oauth.js';
import { exec } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
export const MCP_URL = process.env.TANGEM_MCP_URL || 'https://mcp.tangem.org/mcp';
const STATE_DIR = path.join(os.homedir(), '.tangem-dashboard');

const state = {
  status: 'disconnected', // disconnected | connecting | awaiting-auth | connected | error
  transport: null,        // 'remote' | 'direct'
  authUrl: null,
  error: null,
  serverInfo: null,
  tools: [],
  log: [],
  connectedAt: null,
};
let client = null;

function log(line) {
  const s = String(line).replace(/\s+$/, '');
  if (!s) return;
  state.log.push(`${new Date().toISOString().slice(11, 19)}  ${s}`);
  if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
  const m = s.match(/https:\/\/[^\s"'<>]+/);
  if (m && /authori[sz]e|oauth|tangem|visit/i.test(s) && !/mcp\.tangem\.org\/mcp$/.test(m[0])) {
    state.authUrl = m[0];
    if (state.status === 'connecting') state.status = 'awaiting-auth';
  }
}

export function getStatus() {
  return { ...state, clientConfig: process.env.TANGEM_CLIENT_ID ? 'pre-registered client id' : process.env.TANGEM_CLIENT_METADATA_URL ? 'CIMD url' : process.env.TANGEM_CIMD_TUNNEL === '1' ? 'CIMD via cloudflared tunnel' : null, mock: !!process.env.TANGEM_MCP_MOCK, mcpUrl: MCP_URL, log: state.log.slice(-80), tools: state.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) };
}

async function afterConnect(c, kind) {
  client = c;
  state.status = 'connected';
  state.transport = kind;
  state.authUrl = null;
  state.error = null;
  state.connectedAt = new Date().toISOString();
  state.serverInfo = c.getServerVersion?.() || null;
  const res = await c.listTools();
  state.tools = res.tools || [];
  log(`Connected (${kind}). ${state.tools.length} tools: ${state.tools.map((t) => t.name).join(', ')}`);
  try {
    fs.mkdirSync('logs', { recursive: true });
    fs.writeFileSync('logs/tools.json', JSON.stringify({ serverInfo: state.serverInfo, tools: state.tools }, null, 2));
    log('Saved tool schemas to logs/tools.json');
  } catch {}
}

// ── 1. mcp-remote (stdio) ────────────────────────────────────────────────────
async function connectRemote() {
  const extra = (process.env.MCP_REMOTE_ARGS || '').split(' ').filter(Boolean);
  if (process.env.TANGEM_CLIENT_METADATA_URL && !extra.includes('--client-metadata-url')) extra.push('--client-metadata-url', process.env.TANGEM_CLIENT_METADATA_URL);
  // TANGEM_MCP_MOCK=1 → rehearse against a local mock server instead of Tangem
  const args = process.env.TANGEM_MCP_MOCK
    ? [path.join(path.dirname(new URL(import.meta.url).pathname), 'mock-tangem-mcp.js')]
    : [require.resolve('mcp-remote/dist/proxy.js'), MCP_URL, ...extra];
  if (!process.env.TANGEM_MCP_MOCK) log(`Spawning: mcp-remote ${MCP_URL} ${extra.join(' ')}`);
  if (process.env.TANGEM_MCP_MOCK) log('MOCK MODE — using server/mock-tangem-mcp.js, not the real Tangem MCP');
  const transport = new StdioClientTransport({ command: process.execPath, args, stderr: 'pipe', env: { ...process.env } });
  const c = new Client({ name: 'tangem-wallet-command', version: '1.0.0' });
  const connecting = c.connect(transport);
  transport.stderr?.on('data', (buf) => String(buf).split('\n').forEach(log));
  transport.onclose = () => { if (state.transport === 'remote' || state.status !== 'disconnected') { log('mcp-remote exited'); if (state.status === 'connected') state.status = 'disconnected'; } };
  await connecting;
  await afterConnect(c, 'remote');
}

// ── 2. direct (server-side OAuth: CIMD + PKCE, then Streamable HTTP + bearer) ─
// See server/tangem-oauth.js for why (Tangem has no dynamic client registration).
async function connectDirect(port) {
  const tok = await oauth.getAccessToken(MCP_URL);
  if (tok) {
    try { await connectWithToken(); return; }
    catch (e) { log(`Stored token rejected (${e.message}) — starting a new sign-in`); oauth.clearTokens(); }
  }
  const { authUrl } = await oauth.startAuthorization({ mcpUrl: MCP_URL, port, log });
  state.authUrl = authUrl; state.status = 'awaiting-auth';
  log('Opening Tangem authorisation page (QR) in your browser…');
  state.autoOpened = process.platform === 'darwin' && !process.env.NO_OPEN;
  if (state.autoOpened) exec(`open ${JSON.stringify(authUrl)}`);
}
async function connectWithToken() {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), { fetch: oauth.authedFetch(MCP_URL) });
  const c = new Client({ name: 'tangem-wallet-command', version: '1.1.0' });
  await c.connect(transport);
  await afterConnect(c, 'direct');
}
export async function finishDirectAuth(code, st) {
  try {
    await oauth.handleCallback({ code, state: st, mcpUrl: MCP_URL });
    log('Tokens received — connecting to Tangem MCP');
    await connectWithToken();
  } catch (e) { state.status = 'error'; state.error = e.message; log(`ERROR: ${e.message}`); throw e; }
}
export function authFailed(msg) { state.status = 'error'; state.error = `Authorisation failed: ${msg}`; log(state.error); }

// Resume a previous direct session from ~/.tangem-dashboard tokens. Never starts a new QR / OAuth.
export async function reconnectFromStore(port = 8787) {
  if (isConnected()) return getStatus();
  const tok = await oauth.getAccessToken(MCP_URL);
  if (!tok) return getStatus();
  Object.assign(state, { status: 'connecting', transport: 'direct', authUrl: null, error: null, errorCode: null });
  try {
    await connectWithToken();
    return getStatus();
  } catch (e) {
    log(`Stored token did not reconnect (${e.message}) — use Connect in the header`);
    Object.assign(state, { status: 'disconnected', error: null, errorCode: null, tools: [], connectedAt: null });
    return getStatus();
  }
}

export async function connect(kind = 'direct', port = 8787) {
  if (state.status === 'connected') return getStatus();
  if (state.status === 'connecting' || state.status === 'awaiting-auth') { try { await client?.close(); } catch {} client = null; }
  Object.assign(state, { status: 'connecting', transport: kind, authUrl: null, error: null, errorCode: null, tools: [] });
  const run = kind === 'direct' ? connectDirect(port) : connectRemote();
  run.catch((e) => { state.status = 'error'; state.error = e.message; state.errorCode = e.code || null; log(`ERROR: ${e.message}`); });
  return getStatus();
}

export async function disconnect() {
  try { await client?.close(); } catch {}
  client = null;
  Object.assign(state, { status: 'disconnected', authUrl: null, tools: [], connectedAt: null });
  log('Disconnected');
  return getStatus();
}

export function isConnected() { return state.status === 'connected' && !!client; }
export function tools() { return state.tools; }

function dumpToolLog(name, payload) {
  try {
    fs.mkdirSync('logs', { recursive: true });
    fs.writeFileSync(`logs/raw-${name}.json`, JSON.stringify(payload, null, 2));
  } catch {}
}

function extractToolPayload(err) {
  const data = err?.data;
  if (!data || typeof data !== 'object') return null;
  return data.result || data.structuredContent || data;
}

export async function callTool(name, args = {}) {
  if (!isConnected()) throw new Error('Tangem MCP is not connected');
  log(`→ ${name} ${JSON.stringify(args).slice(0, 200)}`);
  // Use client.request + CallToolResultSchema so we do not run Client.callTool's
  // post-hoc outputSchema check. The installed SDK (1.32.2) throws -32602 when
  // structuredContent has a null for a string field (e.g. quote.expiredAt).
  // Tangem's server may also reject the same shape with -32603; we still log
  // error.data so an intentId/deeplink is not discarded if the write already happened.
  let res;
  try {
    res = await client.request(
      { method: 'tools/call', params: { name, arguments: args } },
      CallToolResultSchema,
      { timeout: 60_000 },
    );
  } catch (e) {
    const recovered = extractToolPayload(e);
    dumpToolLog(name, {
      args,
      error: { message: e.message, code: e.code ?? null, data: e.data ?? null },
      recovered,
    });
    log(`← ${name} ERROR ${e.message}`);
    if (recovered && (recovered.intentId || recovered.deeplink || recovered.structuredContent?.intentId)) {
      const sc = recovered.structuredContent || recovered;
      return {
        isError: false,
        content: recovered.content || [{ type: 'text', text: JSON.stringify(sc) }],
        structuredContent: sc,
        _recoveredFromError: true,
      };
    }
    throw e;
  }
  dumpToolLog(name, { args, result: res });
  log(`← ${name} ${res.isError ? 'ERROR' : 'ok'}`);
  return res;
}
