// CLI fixture: run the real panel on an ephemeral loopback port, without browser/device startup.
// External owner suites use HTTP exactly like a browser; no owner modules or test APIs are injected.
import path from 'node:path';
import http from 'node:http';
import { createServer, REPO } from '@xr-build/control-panel/dev';
const args = process.argv.slice(2).filter(arg => arg !== '--');
if (args.length !== 1 || !args[0].startsWith('--workspace=')) throw new Error('Expected --workspace=<absolute isolated test workspace>');
const workspace = args[0].slice('--workspace='.length);
if (!path.isAbsolute(workspace)) throw new Error('Test workspace must be absolute');
// The panel's same-origin gate uses its configured port, so discover it before construction.
const probe = http.createServer();
await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
const port = (probe.address() as { port: number }).port;
await new Promise<void>((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
const app = createServer({ repo: REPO, workspace, port, recordingsRoot: path.join(workspace, 'test-profile') });
let closing: Promise<void> | undefined;
const close = () => closing ??= app.close();
process.stdin.resume();
process.stdin.once('end', () => void close());
process.once('SIGTERM', () => void close());
process.once('SIGINT', () => void close());
try {
  // Cold discovery can hold the Hands page's first provider read. Finish the initial scan before publishing the
  // fixture's address, as a normally started panel does, without preparing tools or starting devices.
  await app.panel.readPluginServices();
  await new Promise<void>((resolve, reject) => { app.server.once('error', reject); app.server.listen(port, '127.0.0.1', resolve); });
  console.log(`@test-panel http://127.0.0.1:${port}`);
} catch (error) { await close(); throw error; }
