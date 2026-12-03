// Dependency IDs are opaque declaration keys, never filesystem operands. The fetch/lock format
// imposes no ID spelling regex; file locks are keyed by dest, directory members by dest/relative.
import path from 'node:path';

export interface PayloadDependency { id: string; kind: 'file' | 'dir' | 'archive'; dest: string }
export interface DependencyProjection { dependency: PayloadDependency; root: string; file?: string }
export function dependencyProjection(sources: unknown, id: unknown, dependencyRoot: string): DependencyProjection {
  const matches = typeof id === 'string' && Array.isArray(sources) ? sources.filter(s => s && Object.hasOwn(s, 'id') && s.id === id) : [];
  if (matches.length !== 1 || !['file', 'dir', 'archive'].includes(matches[0].kind) || typeof matches[0].dest !== 'string') throw new Error('No unique pinned payload dependency');
  const dependency = matches[0] as PayloadDependency;
  const base = path.resolve(dependencyRoot), destination = path.resolve(base, dependency.dest);
  const relative = path.relative(base, destination);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('Payload dependency destination is outside its dependency root');
  return dependency.kind === 'file'
    ? { dependency, root: path.dirname(destination), file: path.basename(destination) }
    : { dependency, root: destination };
}
export function dependencyMember(projection: DependencyProjection, relative: string) {
  if (projection.file !== undefined && relative !== projection.file) throw new Error('File dependency mapping must name only its exact declared file');
  return { source: path.join(projection.root, relative), key: projection.file === undefined ? `${projection.dependency.dest}/${relative}` : projection.dependency.dest };
}
