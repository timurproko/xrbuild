import { tracingChannel } from 'node:diagnostics_channel';
import { once } from 'node:events';
import { createConnection } from 'node:net';

// Node's process-isolated workers run the preload, but its test coordinator does not.
const watchdog = process.env.XRB_TEST_WATCHDOG;
if (watchdog && process.env.NODE_TEST_CONTEXT === 'child-v8' && process.argv[1]) {
  const [port, key] = watchdog.split(':');
  // Forked fixtures can inherit the preload, but must not join their parent's watch.
  delete process.env.XRB_TEST_WATCHDOG;
  const socket = createConnection({ port: Number(port), host: '127.0.0.1' });
  await once(socket, 'connect');
  socket.on('error', () => socket.destroy());
  socket.setNoDelay(true);
  socket.write(`${JSON.stringify({ key, file: process.argv[1], pid: process.pid, parent: process.ppid, started: performance.timeOrigin })}\n`);
  // An otherwise healthy test process must be able to exit while still registered.
  socket.unref();
  const active = new Set();
  const publish = () => socket.write(`${JSON.stringify([...active].map(test => test.name))}\n`);
  const { start, end } = tracingChannel('node.test');
  start.subscribe(test => { if (test.file) { active.add(test); publish(); } });
  end.subscribe(test => { if (active.delete(test)) publish(); });
}
