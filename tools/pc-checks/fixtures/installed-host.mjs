import fs from 'node:fs';
import path from 'node:path';

// Stand in for the Windows host process, at its file, log, and status boundaries. No tracker or panel is installed in CI.
const state = process.env.TEST_INSTALLED_HOST_STATE;
if (state === 'exit') {
  console.error('app-host is already running');
  process.exitCode = 3;
} else if (process.env.APP_HOST_DATA_DIR || process.env.APP_HOST_LOG_DIR || !process.argv.includes('--status=stdout')) {
  console.error('The launch did not use standalone data and status settings');
  process.exitCode = 1;
} else {
  const config = JSON.parse(fs.readFileSync('app.json', 'utf8'));
  const storage = config.packageStorage;
  const data = storage
    ? path.join(storage.domain === null ? process.env.LOCALAPPDATA : process.env.TEST_LOCALLOW, storage.domain ?? 'Apps', storage.packageId)
    : path.join(process.env.LOCALAPPDATA, config.dataFolder, path.basename(process.execPath, '.exe'));
  const dir = path.join(data, 'logs'), file = path.join(dir, 'host.log');
  const lines = [
    `    0.001 [host] app-host start, exe dir ${process.cwd()}`,
    `    0.002 [host] data ${data}, logs ${dir}`,
    state === 'failed' ? '    3.057 [hands] Hand model session failed to initialize' : '    7.554 [hands] Tracking hand frames',
  ];
  if (state !== 'stale') {
    fs.renameSync(file, `${file}.prev`);
    fs.writeFileSync(file, `${lines.join('\n')}\n`);
  }
  for (const line of lines) console.log(line);
  console.log(`@status ${JSON.stringify(state === 'failed'
    ? { uptimeS: 4, pageFps: 60, handState: 'failed', handsHz: 0, hands: 0 }
    : { uptimeS: 8, pageFps: 60, handState: 'running', handsHz: 56.9, hands: 1 })}`);
  // Each line on stdin asks for one status line cut off mid-way, as a garbled status line reaches the capture.
  process.stdin.on('data', () => console.log('@status {"uptimeS": 9, "pageFps": 60, "handSt'));
  process.stdin.resume();
}
