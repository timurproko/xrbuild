// Package-only launch data: literals are not paths; filesystem operands are explicit and inventoried.
export type MeshPackageArgument = string | { file: string; flag?: string } | { directory: string; flag?: string };
export interface MeshPackageLaunch { program: string; cwd: string; args: MeshPackageArgument[] }
const invalid = (): never => { throw new Error('Invalid mesh package launch path or argument'); };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Canonical relative spelling on both Windows and POSIX; reject rather than normalize escapes. */
export function meshPackagePath(value: unknown, directory = false): value is string {
  return typeof value === 'string' && (directory && value === '.' || value.length <= 240
    && /^(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(value)
    && value.split('/').every(part => !part.endsWith('.') && !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)));
}
const flag = (value: unknown): boolean => typeof value === 'string' && /^--?[a-zA-Z][a-zA-Z0-9-]*$/.test(value);
// Bounded scalar values and switches only. Dots in numeric values are not file extensions.
const scalar = (value: string) => /^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(value) || /^-?\d+(?:\.\d+)?$/.test(value);
function literal(value: string) {
  if (!value || value.length > 256) return false;
  if (value === '--' || flag(value) || scalar(value)) return true;
  const at = value.indexOf('=');
  return at > 0 && flag(value.slice(0, at)) && scalar(value.slice(at + 1));
}
export function meshPackageArguments(value: unknown): MeshPackageArgument[] {
  if (!Array.isArray(value) || value.length > 16) return invalid();
  return value.map(arg => {
    if (typeof arg === 'string') return literal(arg) ? arg : invalid();
    if (!object(arg) || Object.keys(arg).some(key => !['file', 'directory', 'flag'].includes(key))
      || Object.hasOwn(arg, 'file') === Object.hasOwn(arg, 'directory') || arg.flag !== undefined && !flag(arg.flag)) return invalid();
    const directory = Object.hasOwn(arg, 'directory'), value = directory ? arg.directory : arg.file, prefix = arg.flag as string | undefined;
    if (!meshPackagePath(value, directory) || (prefix?.length ?? 0) + 1 + value.length > 256) return invalid();
    return { ...(directory ? { directory: value } : { file: value }), ...(prefix ? { flag: prefix } : {}) };
  });
}
export function meshPackageLaunch(value: unknown): MeshPackageLaunch {
  if (!object(value) || Object.keys(value).some(key => !['program', 'cwd', 'args'].includes(key))
    || !meshPackagePath(value.program) || !meshPackagePath(value.cwd, true)) return invalid();
  return { program: value.program, cwd: value.cwd, args: meshPackageArguments(value.args) };
}

/** Resolve operands against packaged cwd, never the source tree, ambient cwd or filesystem. */
export function resolveMeshPackageArguments(value: unknown, cwd: string, inventory: readonly string[]): string[] {
  if (!meshPackagePath(cwd, true)) return invalid();
  const files = new Set(inventory);
  const directoryMember = (name: string) => name === '.' ? files.size > 0 : inventory.some(file => file.startsWith(`${name}/`));
  if (!directoryMember(cwd)) throw new Error('Mesh package cwd is not inventoried');
  return meshPackageArguments(value).map(arg => {
    if (typeof arg === 'string') return arg;
    const directory = 'directory' in arg, relative = directory ? arg.directory : arg.file;
    const resolved = cwd === '.' ? relative : relative === '.' ? cwd : `${cwd}/${relative}`;
    if (directory ? !directoryMember(resolved) : !files.has(resolved)) throw new Error('Mesh argument references a file or directory outside the inventoried package closure');
    return arg.flag ? `${arg.flag}=${relative}` : relative;
  });
}
