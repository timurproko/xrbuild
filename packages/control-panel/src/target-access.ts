// Operational boundary for trusted JS targets, not a security sandbox for hostile native code.
// Async-local checks cover Node filesystem APIs without restricting unrelated panel jobs.
import nodeFs from 'node:fs';
import promises from 'node:fs/promises';
import childProcess from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
import { registerHooks, syncBuiltinESMExports } from 'node:module';
import threads from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

interface Access { name: string; read: string[]; write: string[]; violations: string[]; descriptors: Map<number, string>; toolProcesses?: boolean; toolActive?: boolean; toolOwner?: symbol; locks?: string[] }

/** Reviewed, pre-bound operations from trusted packager preparation, never target-supplied commands.
 * Native tools remain trusted same-user code, not an OS security sandbox.
 */
export interface PreparedTargetTool {
  readonly reads?: readonly string[];
  /** Exact resource-lock filenames only, not extra writable resource directories. */
  readonly locks?: readonly string[];
  readonly subprocesses?: boolean;
  run(): Promise<unknown>;
}
export type TargetTools = Readonly<Record<string, () => Promise<unknown>>>;
const toolOwners = new WeakMap<TargetTools, symbol>();
const context = new AsyncLocalStorage<Access>();
const lstat = nodeFs.lstatSync, realpath = nodeFs.realpathSync.native;
const inside = (root: string, file: string) => { const rel = path.relative(root, file); return !rel || rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel); };
let installed = false;
/** Canonicalize existing prefixes (including Windows 8.3 names), but never follow links. */
function canonicalAccessPath(file: string): string {
  const absolute = path.resolve(file);
  let current = absolute, existing: string | undefined;
  while (true) {
    try {
      if (lstat(current).isSymbolicLink()) throw new Error(`Target path uses a symbolic link or junction: ${absolute}`);
      existing ??= current;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    if (path.dirname(current) === current) break;
    current = path.dirname(current);
  }
  if (!existing) throw new Error(`Target path has no existing parent: ${absolute}`);
  return path.join(realpath(existing), path.relative(existing, absolute));
}
function refuse(access: Access, file: unknown, action: string): never {
  const message = `Target ${access.name}: ${action} refused outside permitted tree: ${String(file)}`;
  access.violations.push(message); throw new Error(message);
}
function check(file: unknown, write: boolean, metadata = false) {
  const access = context.getStore(); if (!access) return;
  if (typeof file === 'number') {
    const known = access.descriptors.get(file);
    if (!known) refuse(access, file, 'unknown descriptor');
    file = known;
  }
  if (!(typeof file === 'string' || Buffer.isBuffer(file) || file instanceof URL)) refuse(access, file, 'descriptor access');
  const absolute = path.resolve(file instanceof URL ? fileURLToPath(file) : String(file));
  let canonical: string;
  try { canonical = canonicalAccessPath(absolute); }
  catch { refuse(access, absolute, 'linked or inaccessible path'); }
  if (write && access.read.some(root => inside(root, canonical))) refuse(access, absolute, 'write to verified tree');
  const roots = write ? access.write : [...access.read, ...access.write];
  if (!access.locks?.includes(canonical) && !roots.some(root => inside(root, canonical) || metadata && inside(canonical, root))) refuse(access, absolute, write ? 'write' : 'read');
}
function writing(flags: unknown = 'r') {
  return typeof flags === 'number' ? (flags & (nodeFs.constants.O_WRONLY | nodeFs.constants.O_RDWR | nodeFs.constants.O_CREAT | nodeFs.constants.O_TRUNC | nodeFs.constants.O_APPEND)) !== 0 : typeof flags !== 'string' || !['r', 'rs', 'sr'].includes(flags);
}
function install() {
  if (installed) return; installed = true;
  const reads = ['access', 'exists', 'readFile', 'readdir', 'readlink', 'realpath', 'stat', 'lstat', 'statfs', 'opendir', 'openAsBlob', 'watch', 'watchFile', 'unwatchFile'];
  const writes = ['appendFile', 'chmod', 'chown', 'lchmod', 'lchown', 'lutimes', 'mkdir', 'mkdtemp', 'mkdtempDisposable', 'rm', 'rmdir', 'truncate', 'unlink', 'utimes', 'writeFile'];
  const wrap = (object: any, name: string, inspect: (args: any[]) => void, promise = false) => {
    const original = object[name]; if (typeof original !== 'function') return;
    const invoke = function(this: unknown, ...args: any[]) { inspect(args); return Reflect.apply(original, this, args); };
    object[name] = promise ? async function(this: unknown, ...args: any[]) { return Reflect.apply(invoke, this, args); } : invoke;
    if (original.native) object[name].native = function(...args: any[]) { inspect(args); return original.native(...args); };
    for (const key of Object.getOwnPropertySymbols(original)) {
      const value = original[key];
      Object.defineProperty(object[name], key, { value: typeof value === 'function' ? function(this: unknown, ...args: any[]) { inspect(args); return Reflect.apply(value, this, args); } : value, configurable: true });
    }
  };
  for (const [object, promise] of [[nodeFs, false], [promises, true]] as const) {
    for (const name of reads) for (const variant of promise ? [name] : [name, `${name}Sync`]) wrap(object, variant, args => check(args[0], false, ['stat', 'lstat', 'realpath', 'access', 'exists'].includes(name)), promise);
    for (const name of writes) for (const variant of promise ? [name] : [name, `${name}Sync`]) wrap(object, variant, args => check(args[0], true), promise);
    for (const name of ['copyFile', 'cp', 'rename', 'link']) for (const variant of promise ? [name] : [name, `${name}Sync`]) wrap(object, variant, args => { check(args[0], name === 'rename' || name === 'link'); check(args[1], true); }, promise);
    for (const name of promise ? ['symlink'] : ['symlink', 'symlinkSync']) wrap(object, name, args => { const access = context.getStore(); if (access) refuse(access, args[1], 'link creation'); }, promise);
    for (const name of ['glob', 'globSync']) wrap(object, name, args => { const access = context.getStore(); if (access) refuse(access, args[0], 'unbounded glob'); }, promise);
  }
  const open = promises.open.bind(promises), openSync = nodeFs.openSync.bind(nodeFs), openCallback = nodeFs.open.bind(nodeFs);
  promises.open = async (...args: Parameters<typeof promises.open>) => {
    check(args[0], writing(args[1])); const handle = await open(...args), access = context.getStore();
    if (access) {
      access.descriptors.set(handle.fd, args[0] instanceof URL ? fileURLToPath(args[0]) : String(args[0]));
      for (const name of ['appendFile', 'chmod', 'chown', 'createWriteStream', 'truncate', 'utimes', 'write', 'writeFile', 'writev']) {
        const original = (handle as any)[name];
        (handle as any)[name] = function(...values: any[]) { check(args[0], true); return Reflect.apply(original, handle, values); };
      }
    }
    return handle;
  };
  (nodeFs as any).openSync = (...args: any[]) => { check(args[0], writing(args[1])); const fd = (openSync as any)(...args); context.getStore()?.descriptors.set(fd, String(args[0])); return fd; };
  (nodeFs as any).open = (...args: any[]) => {
    check(args[0], writing(args[1])); const access = context.getStore(), callback = args.pop();
    return (openCallback as any)(...args, (error: unknown, fd: number) => { if (!error) access?.descriptors.set(fd, String(args[0])); callback(error, fd); });
  };
  for (const name of ['read', 'readSync', 'readv', 'readvSync', 'fstat', 'fstatSync']) wrap(nodeFs, name, args => check(args[0], false));
  for (const name of ['write', 'writeSync', 'writev', 'writevSync', 'fchmod', 'fchmodSync', 'fchown', 'fchownSync', 'ftruncate', 'ftruncateSync', 'futimes', 'futimesSync']) wrap(nodeFs, name, args => check(args[0], true));
  wrap(nodeFs, 'createReadStream', args => { check(args[0], writing(args[1]?.flags)); if (args[1]?.fd !== undefined) check(args[1].fd, false); });
  wrap(nodeFs, 'createWriteStream', args => { check(args[0], true); if (args[1]?.fd !== undefined) check(args[1].fd, true); });
  for (const name of ['exec', 'execSync', 'execFile', 'execFileSync', 'spawn', 'spawnSync', 'fork']) wrap(childProcess, name, args => { const access = context.getStore(); if (access && !access.toolProcesses) refuse(access, args[0], 'subprocess'); });
  const Worker = threads.Worker;
  threads.Worker = new Proxy(Worker, { construct(target, args, newTarget) {
    const access = context.getStore(); if (access) refuse(access, args[0], 'worker');
    return Reflect.construct(target, args, newTarget);
  } });
  for (const name of ['dlopen', 'chdir'] as const) wrap(process, name, args => { const access = context.getStore(); if (access) refuse(access, args[0], name); });
  registerHooks({ resolve(specifier, options, next) {
    const resolved = next(specifier, options);
    if (context.getStore() && !resolved.url.startsWith('node:')) {
      if (!resolved.url.startsWith('file:')) refuse(context.getStore()!, resolved.url, 'module import');
      check(new URL(resolved.url), false);
    }
    return resolved;
  } });
  syncBuiltinESMExports();
}

export async function withTargetAccess<T>(name: string, roots: string | readonly string[], outputs: string[], run: () => Promise<T>, tools?: TargetTools): Promise<T> {
  const active = context.getStore(); if (active) refuse(active, name, 'nested target boundary');
  install();
  const read = (typeof roots === 'string' ? [roots] : roots).map(canonicalAccessPath), write = outputs.map(canonicalAccessPath);
  if (read.some(input => write.some(output => inside(input, output) || inside(output, input)))) throw new Error(`Target ${name}: output overlaps a verified tree`);
  const access: Access = { name, read, write, violations: [], descriptors: new Map(), toolOwner: tools && toolOwners.get(tools) };
  const result = await context.run(access, run);
  if (access.violations.length) throw new Error(access.violations.join('\n'));
  return result;
}

/** Bind once before target execution. Each zero-argument operation gets only its reviewed resources.
 * Preparers are trusted installed code just like setup hooks; review their resource paths and native
 * invocation before shipping them. A target cannot register operations or pass a command/callback.
 */
export function bindTargetTools(name: string, definitions: Readonly<Record<string, PreparedTargetTool>>): TargetTools {
  if (context.getStore()) throw new Error('Cannot register tool capabilities during target execution');
  const tools: Record<string, () => Promise<unknown>> = Object.create(null), owner = Symbol(name);
  for (const [key, definition] of Object.entries(definitions)) {
    if (!/^[a-z][a-zA-Z0-9]{0,63}$/.test(key) || typeof definition.run !== 'function') throw new Error('Invalid prepared target tool');
    const run = definition.run.bind(definition), subprocesses = definition.subprocesses === true;
    const reads = (definition.reads ?? []).map(canonicalAccessPath), locks = (definition.locks ?? []).map(canonicalAccessPath);
    if ([...reads, ...locks].some(root => path.dirname(root) === root)) throw new Error('Tool capability cannot grant a volume root');
    tools[key] = async (...args: unknown[]) => {
      const access = context.getStore();
      if (!access || access.name !== name || access.toolOwner !== owner || access.toolActive) throw new Error(`Tool ${key} is outside its target invocation`);
      if (args.length) refuse(access, key, 'tool arguments');
      for (const resource of [...reads, ...locks]) if ([...access.read, ...access.write].some(root => inside(root, resource) || inside(resource, root))) refuse(access, resource, 'tool resource overlaps target trees');
      for (const lock of locks) if (lstatIfPresent(lock)?.isDirectory()) refuse(access, lock, 'tool lock directory');
      return context.run({ ...access, read: [...access.read, ...reads], locks: [...access.locks ?? [], ...locks], toolProcesses: subprocesses, toolActive: true }, run);
    };
  }
  toolOwners.set(tools, owner);
  return Object.freeze(tools);
}
function lstatIfPresent(file: string) {
  try { return lstat(file); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; return undefined; }
}

/** Reviewed ZIP capability: archive already staged bytes, never a target-supplied command. */
export function archiveVerifiedFolder(folder: string, file: string): Promise<void> {
  check(folder, false); check(file, true);
  const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
  // Compress-Archive silently omits Hidden-attribute files. Archive the verified directory itself,
  // including every planned dot/hidden file, rather than applying a second shell/provider filter.
  // Windows .NET Framework CreateFromDirectory writes backslash member names. Author
  // canonical ZIP paths explicitly instead of teaching readers to normalize unsafe names.
  const command = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression; Add-Type -AssemblyName System.IO.Compression.FileSystem; $root=[System.IO.Path]::GetFullPath(${quote(folder)}).TrimEnd([char]92,[char]47); $zip=[System.IO.Compression.ZipFile]::Open(${quote(file)},[System.IO.Compression.ZipArchiveMode]::Create); try { foreach($source in [System.IO.Directory]::EnumerateFiles($root,'*',[System.IO.SearchOption]::AllDirectories)) { $name=$source.Substring($root.Length+1).Replace([char]92,[char]47); [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$source,$name,[System.IO.Compression.CompressionLevel]::Optimal) | Out-Null } } finally { $zip.Dispose() }`;
  return context.exit(() => new Promise((resolve, reject) => {
    const executable = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
    childProcess.execFile(executable, ['-NoProfile', '-NonInteractive', '-Command', command], { windowsHide: true }, (error, _stdout, stderr) => error ? reject(new Error(`could not create package archive: ${stderr.trim() || error.message}`)) : resolve());
  }));
}
