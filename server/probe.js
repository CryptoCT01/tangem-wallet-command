// npm run probe — checks the Tangem MCP endpoint WITHOUT authenticating:
// unauthenticated initialize (expects 401) + OAuth discovery metadata.
const MCP = process.env.TANGEM_MCP_URL || 'https://mcp.tangem.org/mcp';
const r = await fetch(MCP, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'probe', version: '0' } } }) });
console.log('initialize →', r.status, r.headers.get('www-authenticate') || '');
const rm = (r.headers.get('www-authenticate') || '').match(/resource_metadata="([^"]+)"/)?.[1];
if (rm) {
  const prm = await (await fetch(rm)).json(); console.log('protected resource:', prm);
  const as = prm.authorization_servers?.[0];
  if (as) { const m = await (await fetch(`${as}/.well-known/oauth-authorization-server`)).json(); console.log('auth server:', { issuer: m.issuer, authorization_endpoint: m.authorization_endpoint, token_endpoint: m.token_endpoint, registration_endpoint: m.registration_endpoint || '(none — no dynamic registration advertised)', client_id_metadata_document_supported: m.client_id_metadata_document_supported, device_authorization_endpoint: m.device_authorization_endpoint, pkce: m.code_challenge_methods_supported }); }
}
