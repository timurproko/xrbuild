// Disposable process tree for dev-launcher.test.ts. Every process that a parent creates is recorded by that parent,
// from the pid spawn returns, so the test knows exactly which processes must be gone.
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

const [mode, file, ...rest] = process.argv.slice(2);
const record = pid => appendFileSync(file, `${pid}\n`);
const recorded = () => { try { return readFileSync(file, 'utf8').split('\n').filter(Boolean).length; } catch { return 0; } };
// detached: libuv otherwise puts a child in its own kill-on-exit job, which would end it with its parent and hide what the launcher's job does.
const child = (childMode, ...args) => {
  const c = spawn(process.execPath, [process.argv[1], childMode, file, ...args], { stdio: 'ignore', windowsHide: true, detached: true });
  record(c.pid);
  return c;
};
const until = async (count) => { while (recorded() < count) await new Promise(r => setTimeout(r, 10)); };
// A finite backstop: a containment failure must not leave a detached process running after the test.
const idle = () => { setInterval(() => {}, 1000); setTimeout(() => process.exit(0), 120000); };

if (mode === 'idle') idle();
// Forks at once, before anything else runs; each child forks again at once.
else if (mode === 'forker') { child('idle'); child('idle'); idle(); }
else if (mode === 'tree') {
  // tree <file> <forkers> <exit|hold> [code]: a burst of forkers, then the root exits (or holds for Stop).
  const forkers = Number(rest[0]);
  for (let i = 0; i < forkers; i++) child('forker');
  await until(forkers * 3);
  if (rest[1] === 'hold') idle(); else process.exit(Number(rest[2] ?? 0));
} else if (mode === 'orphan') {
  // The middle process starts the grandchild and exits before the root does.
  const mid = child('spawner');
  await until(2);
  if (mid.exitCode === null) await new Promise(resolve => mid.once('exit', resolve));
  process.exit(0);
} else if (mode === 'spawner') { child('idle'); process.exit(0); }
else if (mode === 'probe') {
  // What the launcher gave this process: its folder and how much input it can read from the caller (none, when stdin is NUL).
  let bytes = 0; const report = (extra = {}) => { console.log(JSON.stringify({ cwd: process.cwd(), stdin: bytes, ...extra })); process.exit(0); };
  process.stdin.on('data', d => { bytes += d.length; }); process.stdin.on('end', () => report());
  setTimeout(() => report({ hung: true }), 3000);
} else if (mode === 'exit') process.exit(Number(rest[0] ?? 0));
else if (mode === 'ipc') {
  // The prepared worker's shape: ready to the owner, then an activate message back.
  process.on('message', message => { if (message === 'activate') process.send('activated', () => process.exit(0)); });
  process.send('ready');
} else { console.error(`unknown mode ${mode}`); process.exit(64); }
