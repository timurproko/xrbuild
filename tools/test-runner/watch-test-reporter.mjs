// The test runner's own word that it has finished with a test file, for the file deadline (file-watchdog.mjs). Node
// finishes a file only once its process has exited and its output has closed, and a process the file left behind can
// keep that output open after the file's own process is gone. This reporter runs in Node's test coordinator and prints
// nothing.
import { once } from 'node:events';
import { createConnection } from 'node:net';
import path from 'node:path';

export default async function* watchTestFiles(source) {
  const [port, key] = (process.env.XRB_TEST_WATCHDOG ?? '').split(':');
  const socket = createConnection({ port: Number(port), host: '127.0.0.1' });
  await once(socket, 'connect');
  socket.on('error', () => socket.destroy());
  socket.setNoDelay(true);
  socket.write(`${JSON.stringify({ key, runner: process.pid })}\n`);
  try {
    for await (const { type, data } of source) {
      // A file's own entry carries its path as its name; the tests inside it carry theirs.
      if (type === 'test:complete' && data.nesting === 0 && data.file && path.resolve(data.name) === data.file) socket.write(`${JSON.stringify({ finished: data.file })}\n`);
    }
  } finally { socket.end(); }
}
