import { tracingChannel } from 'node:diagnostics_channel';
import { once } from 'node:events';
import { createConnection } from 'node:net';

// Node forwards --import to its test workers. Use ancestry to exclude the coordinator and fixture grandchildren.
if (process.ppid === Number(process.env.XRB_TEST_WATCHDOG_PARENT)) {
  process.env.XRB_TEST_WATCHDOG_COORDINATOR = String(process.pid);
} else if (process.ppid === Number(process.env.XRB_TEST_WATCHDOG_COORDINATOR) && process.argv[1]) {
  const [port, key] = process.env.XRB_TEST_WATCHDOG.split(':');
  const socket = createConnection({ port: Number(port), host: '127.0.0.1' });
  await once(socket, 'connect');
  socket.on('error', () => socket.destroy());
  socket.setNoDelay(true);
  socket.write(`${JSON.stringify({ key, file: process.argv[1], pid: process.pid })}\n`);
  // An otherwise healthy test process must be able to exit while still registered.
  socket.unref();
  const active = new Set();
  const publish = () => socket.write(`${JSON.stringify([...active].map(test => test.name))}\n`);
  const { start, end } = tracingChannel('node.test');
  start.subscribe(test => { if (test.file) { active.add(test); publish(); } });
  end.subscribe(test => { if (active.delete(test)) publish(); });
}
