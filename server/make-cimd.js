// npm run cimd -- https://<where-you-host-it>/client-metadata.json [port]
// Writes cimd/client-metadata.json with client_id = that exact URL (CIMD requires a byte-for-byte match).
import fs from 'node:fs';
import { clientMetadataDoc } from './tangem-oauth.js';
const url = process.argv[2]; const port = Number(process.argv[3] || process.env.PORT || 8787);
if (!url || !/^https:\/\/[^/]+\/.+/.test(url)) { console.error('Usage: npm run cimd -- https://host/path/client-metadata.json [port]'); process.exit(1); }
fs.mkdirSync('cimd', { recursive: true });
fs.writeFileSync('cimd/client-metadata.json', JSON.stringify(clientMetadataDoc(url, port), null, 2) + '\n');
console.log(`Wrote cimd/client-metadata.json (client_id=${url}, redirect port ${port}).\nHost it at exactly that URL (Content-Type: application/json), then run:\n  TANGEM_CLIENT_METADATA_URL=${url} ./start.sh`);
