// Tangem Wallet Command — local server (zero framework, Node >= 18).
// Serves the dashboard and a tiny JSON API; LIVE mode talks to the Tangem MCP.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);

// Load .env (gitignored) — the only place API keys live besides your shell env.
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {}

const { sampleSnapshot } = await import('./sample-data.js');
const { getPrices, getYields } = await import('./market.js');
const mcp = await import('./mcp-client.js');
const adapter = await import('./adapter.js');
const actions = await import('./tangem-actions.js');
const agent = await import('./agent.js');
const oauth = await import('./tangem-oauth.js');
const fees = await import('./fees.js');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1'; // local only — wallet data never leaves your laptop
const PUB = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon' };
const WRITE_TOOL = /intent_create|send_transaction/;

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}
async function body(req) {
  let s = ''; for await (const c of req) { s += c; if (s.length > 5e6) throw new Error('Body too large'); }
  return s ? JSON.parse(s) : {};
}
function strip(snap) { // drop raw payloads from the API response (kept in logs/)
  return { ...snap, assets: snap.assets.map(({ raw, ...a }) => a), activity: snap.activity.map(({ raw, ...t }) => t) };
}

let lastLive = null, lastImport = null;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;
  // Requests arriving through the optional CIMD tunnel may ONLY read the metadata doc.
  const th = oauth.tunnelHost();
  if (th && req.headers.host === th && p !== '/oauth/client-metadata.json') { res.writeHead(404); return res.end(); }
  if (p === '/oauth/client-metadata.json') {
    const id = process.env.TANGEM_CLIENT_METADATA_URL || (th ? `https://${th}/oauth/client-metadata.json` : `http://127.0.0.1:${PORT}/oauth/client-metadata.json`);
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*' });
    return res.end(JSON.stringify(oauth.clientMetadataDoc(id, PORT), null, 2));
  }
  try {
    // ── API ────────────────────────────────────────────────────────────────
    if (p === '/api/health') return send(res, 200, { ok: true, version: '1.0.0' });
    if (p === '/api/snapshot') {
      const mode = url.searchParams.get('mode') || 'demo';
      if (mode === 'demo') return send(res, 200, sampleSnapshot());
      if (mode === 'import') return lastImport ? send(res, 200, strip(lastImport)) : send(res, 404, { error: 'Nothing imported yet' });
      if (!mcp.isConnected()) return send(res, 409, { error: 'Tangem MCP not connected', status: mcp.getStatus().status });
      lastLive = await adapter.fetchSnapshot();
      return send(res, 200, strip(lastLive));
    }
    if (p === '/api/prices') return send(res, 200, await getPrices((url.searchParams.get('symbols') || '').split(',').filter(Boolean)));
    if (p === '/api/yields' && url.searchParams.get('mode') === 'demo') return send(res, 200, { source: 'example', options: (await import('./sample-data.js')).SAMPLE_YIELDS });
    if (p === '/api/yields') return send(res, 200, await getYields((url.searchParams.get('symbols') || '').split(',').filter(Boolean), (url.searchParams.get('chains') || '').split(',').filter(Boolean)));
    if (p === '/api/live/status') return send(res, 200, { ...mcp.getStatus(), roles: mcp.isConnected() ? adapter.discover() : {}, map: adapter.loadMap() });
    if (p === '/api/live/connect' && req.method === 'POST') { const b = await body(req); return send(res, 200, await mcp.connect(b.transport || 'direct', PORT)); }
    if (p === '/api/live/disconnect' && req.method === 'POST') return send(res, 200, await mcp.disconnect());
    if (p === '/api/live/map' && req.method === 'POST') return send(res, 200, adapter.saveMap(await body(req)));
    if (p === '/api/live/call' && req.method === 'POST') {
      const b = await body(req);
      if (WRITE_TOOL.test(b.name) && !b.confirmed) return send(res, 400, { error: 'This looks like a transaction-request tool. Use the Request flow (confirmed:true) — it only creates a request you approve in the Tangem app.' });
      const r = await mcp.callTool(b.name, b.args || {});
      return send(res, 200, { result: r, parsed: adapter.parseResult(r) });
    }
    if (p === '/api/live/draft' && req.method === 'POST') { const b = await body(req); return send(res, 200, adapter.draftRequest(b.kind, b.values || {})); }
    if (p === '/api/live/prepare-swap' && req.method === 'POST') {
      if (!mcp.isConnected()) return send(res, 409, { ok: false, error: 'Tangem MCP not connected' });
      try { return send(res, 200, await actions.prepareSwap(await body(req))); }
      catch (e) { return send(res, 400, { ok: false, error: e.message, reason: e.message }); }
    }
    if (p === '/api/live/prepare-send' && req.method === 'POST') {
      if (!mcp.isConnected()) return send(res, 409, { ok: false, error: 'Tangem MCP not connected' });
      try { return send(res, 200, await actions.prepareSend(await body(req))); }
      catch (e) { return send(res, 400, { ok: false, error: e.message, reason: e.message }); }
    }
    if (p === '/api/live/check-intent' && req.method === 'POST') {
      if (!mcp.isConnected()) return send(res, 409, { ok: false, error: 'Tangem MCP not connected' });
      const b = await body(req);
      try { return send(res, 200, await actions.checkIntent(b.intentId, { kind: b.kind, network: b.network, toNetwork: b.toNetwork })); }
      catch (e) { return send(res, 400, { ok: false, phase: 'error', label: 'Error', error: e.message, reason: e.message, message: e.message }); }
    }
    if (p === '/api/fees/lookup' && req.method === 'POST') {
      try { return send(res, 200, await fees.lookupFee(await body(req))); }
      catch (e) { return send(res, 400, { ok: false, error: e.message }); }
    }
    if (p === '/api/live/request' && req.method === 'POST') {
      // Creates a swap/transfer REQUEST. The Tangem MCP cannot sign: the request
      // opens in the Tangem app where the user reviews and taps the card.
      const b = await body(req);
      if (!b.confirmed) return send(res, 400, { error: 'confirmed:true required' });
      if (!b.tool) return send(res, 400, { error: 'No swap/transfer tool mapped yet — see MCP console' });
      if (!actions.WRITE_TOOLS.has(b.tool)) return send(res, 400, { error: `Refusing to call ${b.tool} as a request — not a swap/send intent tool` });
      let r;
      try {
        r = await mcp.callTool(b.tool, b.args || {});
      } catch (e) {
        const recovered = e.data?.result || e.data?.structuredContent || e.data;
        const parsed = recovered && typeof recovered === 'object'
          ? (adapter.parseResult(recovered) || recovered.structuredContent || recovered)
          : null;
        if (parsed && (parsed.intentId || parsed.deeplink)) {
          return send(res, 200, { result: { isError: false, _recoveredFromError: true }, parsed, warning: e.message });
        }
        return send(res, 400, { error: e.message, reason: e.message, code: e.code ?? null, parsed: parsed || undefined });
      }
      if (r.isError) {
        const msg = actions.toolErrorMessage(r) || 'Tangem rejected the request';
        const parsed = adapter.parseResult(r);
        return send(res, 400, { error: msg, result: r, parsed });
      }
      return send(res, 200, { result: r, parsed: adapter.parseResult(r) });
    }
    if (p === '/api/import' && req.method === 'POST') { lastImport = adapter.snapshotFromImport(await body(req)); return send(res, 200, strip(lastImport)); }
    if (p === '/oauth/callback') {
      const code = url.searchParams.get('code');
      if (!code) { const why = `${url.searchParams.get('error') || 'no code'} ${url.searchParams.get('error_description') || ''}`.trim(); mcp.authFailed(why); return send(res, 400, `<body style="background:#03050a;color:#ff5d6c;font:16px monospace;padding:40px">Tangem authorisation failed: ${why.replace(/[<>&]/g, '')}</body>`, 'text/html'); }
      try { await mcp.finishDirectAuth(code, url.searchParams.get('state')); }
      catch (e) { return send(res, 400, `<body style="background:#03050a;color:#ff5d6c;font:16px monospace;padding:40px">Sign-in failed: ${String(e.message).replace(/[<>&]/g, '')}</body>`, 'text/html'); }
      return send(res, 200, '<body style="background:#03050a;color:#3ee8f0;font:16px monospace;padding:40px">Tangem MCP connected ✓ — you can close this tab and return to the dashboard.<script>setTimeout(()=>window.close(),1500)</script></body>', 'text/html');
    }
    // ── DeepSeek agent ──
    if (p === '/api/agent/status') return send(res, 200, agent.status());
    if (p === '/api/agent/context' && req.method === 'POST') return send(res, 200, agent.setContext(await body(req)));
    if (p === '/api/agent/scan' && req.method === 'POST') { try { return send(res, 200, await agent.scan('manual')); } catch (e) { return send(res, 400, { error: e.message }); } }
    if (p === '/api/agent/reports' && req.method === 'GET') return send(res, 200, { reports: agent.reports() });
    if (p === '/api/agent/reports' && req.method === 'DELETE') { agent.clearReports(); return send(res, 200, { ok: true }); }
    if (p === '/api/agent/auto' && req.method === 'POST') return send(res, 200, agent.setAuto(await body(req)));
    if (p === '/api/agent/model' && req.method === 'POST') return send(res, 200, agent.setModel((await body(req)).model));
    if (p.startsWith('/api/')) return send(res, 404, { error: 'Not found' });

    // ── static ─────────────────────────────────────────────────────────────
    const f = path.join(PUB, p === '/' ? 'index.html' : path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, 'Not found', 'text/plain');
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    console.error('[api]', p, e);
    send(res, 500, { error: e.message });
  }
});

server.listen(PORT, HOST, () => {
  const u = `http://localhost:${PORT}`;
  const ag = agent.status();
  console.log(`\n  ◆ Tangem Wallet Command running → ${u}\n    Agent: ${ag.hasKey ? ag.provider + ' · ' + ag.model : 'no API key → SAMPLE reports (see README)'}\n    DEMO mode works offline. Flip to LIVE in the header to connect the Tangem MCP.\n`);
  if (process.platform === 'darwin' && !process.env.NO_OPEN) exec(`open ${u}`);
  mcp.reconnectFromStore(PORT).catch((e) => console.warn('[mcp] stored session not resumed:', e.message));
});
process.on('SIGINT', async () => { oauth.stopTunnel(); await mcp.disconnect().catch(() => {}); process.exit(0); });
process.on('exit', () => oauth.stopTunnel());
