// A local relay with a stand-in AI provider behind it, as a process, so suites outside the plugin can run the real relay
// code over HTTP without importing it. The admin token comes from RELAY_ADMIN_TOKEN; stdin closing stops it.
import http from 'node:http';
import { startLocalRelay } from './local.mjs';

const adminToken = process.env.RELAY_ADMIN_TOKEN;
if (!adminToken) throw new Error('RELAY_ADMIN_TOKEN is required');
const provider = http.createServer((req, res) => {
  req.resume();
  req.on('end', () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ model: 'gpt-4o-mini', choices: [{ message: { content: 'Hello' } }], usage: { prompt_tokens: 3, completion_tokens: 2 } })); });
});
await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
const relay = await startLocalRelay({ env: { ADMIN_TOKEN: adminToken, GATEWAY_TOKEN: 'stand-in-gateway-token', GATEWAY_BASE: `http://127.0.0.1:${provider.address().port}/v1/account/gateway` } });
const stop = async () => { await relay.close(); provider.closeAllConnections?.(); provider.close(); };
process.stdin.resume();
process.stdin.once('end', () => void stop());
console.log(`@relay ${relay.address}`);
