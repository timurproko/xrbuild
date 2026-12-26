import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const preload = new URL('./watch-test-worker.mjs', import.meta.url).href;

async function stopWorker(pid) {
  if (process.platform === 'win32') {
    // Killing just Node can leave Chrome and other fixture children holding the worker's pipes.
    const stopped = await new Promise(resolve => execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'],
      { windowsHide: true, timeout: 5000 }, error => resolve(!error)));
    if (stopped) return;
  }
  try { process.kill(pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
}

export async function withFileWatchdog(limit, { cwd, env, onTimeout }, run) {
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 2 ** 31 - 1) throw new Error('XRB_TEST_FILE_LIMIT_MS must be a positive Node timer interval in milliseconds');
  const key = randomUUID(), sockets = new Set(), stopping = [];
  let expired = false, coordinator;
  const server = createServer(socket => {
    sockets.add(socket);
    let buffer = '', timer, worker, active = [];
    socket.setEncoding('utf8');
    socket.on('error', () => socket.destroy());
    socket.once('close', () => { clearTimeout(timer); sockets.delete(socket); });
    socket.on('data', chunk => {
      buffer += chunk;
      for (let end; (end = buffer.indexOf('\n')) >= 0;) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        let event;
        try { event = JSON.parse(line); } catch { socket.destroy(); return; }
        if (!worker) {
          if (event?.key !== key || !coordinator || event.parent !== coordinator || !Number.isSafeInteger(event.pid) || event.pid <= 0 || typeof event.file !== 'string') { socket.destroy(); return; }
          worker = event;
          // The preload registers from the worker process, not from Node's queue or ordered reporter.
          timer = setTimeout(() => {
            expired = true;
            const file = path.relative(cwd, worker.file.startsWith('file:') ? fileURLToPath(worker.file) : worker.file).split(path.sep).join('/');
            const names = active.map(name => name.replace(/\s+/g, ' '));
            stopping.push(stopWorker(worker.pid).catch(error => console.error(`[test-runner] Could not stop ${file}: ${error.message}`)));
            onTimeout(file, names, limit);
          }, limit);
        } else if (Array.isArray(event) && event.every(name => typeof name === 'string')) active = event;
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const status = await run(preload, { ...env, XRB_TEST_WATCHDOG: `${server.address().port}:${key}` }, child => { coordinator = child.pid; });
    return expired && status === 0 ? 1 : status;
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
    await Promise.all(stopping);
  }
}
