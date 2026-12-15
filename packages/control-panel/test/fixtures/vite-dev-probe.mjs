// An isolated Vite invocation: do not inherit Vite's NODE_ENV changes or load its native modules into the packaging test process.
import { createServer } from 'vite';

let server;
try {
  server = await createServer({ root: process.argv[2], server: { host: '127.0.0.1' }, logLevel: 'silent' });
  process.once('disconnect', () => void server.close());
  await server.listen(0);
  process.send(server.resolvedUrls.local[0]);
} catch (error) {
  console.error(error);
  await server?.close();
  process.exitCode = 1;
  if (process.connected) process.disconnect();
}
