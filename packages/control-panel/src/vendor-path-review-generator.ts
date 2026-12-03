// Explicit author operation, never run by Build. Output is a review candidate, not an approval.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { digest, plainPath, portableFile, runtimePortableFile } from './package-content.ts';
import { scanDeliveryFile } from './delivery-scan.ts';
import { parseVendorPathExceptions, summarizePathFindings, MAX_VENDOR_REVIEW_FILES, MAX_VENDOR_REVIEW_BYTES, type VendorPathException, type UpstreamPathFinding } from './vendor-path-reviews.ts';

export interface SupplierReviewInput { dependency: string; dependencyPath: string; path: string; /** Catalogue consistency only, never a substitute for an independent pin. */ sha256?: string }
/** Coarse catalogues select input files only. Every admitted finding is regenerated from pinned bytes. */
export function reviewInputsFromCatalog(value: any, dependency: string, prefix = '.'): SupplierReviewInput[] {
  if (!value || value.version !== 1 || !Array.isArray(value.files) || value.files.length > MAX_VENDOR_REVIEW_FILES || Object.keys(value).some(k => !['version', 'generation', 'coreRevision', 'scope', 'files'].includes(k))) throw new Error('Invalid supplier findings catalogue');
  if (prefix !== '.') runtimePortableFile(prefix);
  return value.files.flatMap((file: any) => {
    if (!file || typeof file.packaged !== 'boolean' || !Array.isArray(file.findings) || file.findings.some((v: unknown) => typeof v !== 'string') || Object.keys(file).some(k => !['path', 'sha256', 'packaged', 'findings'].includes(k))) throw new Error('Invalid supplier catalogue file');
    if (!file.packaged) return [];
    if (typeof file.path !== 'string' || typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error('Supplier catalogue needs exact paths and SHA-256');
    if (!file.findings.length || file.findings.some((v: string) => v !== 'absolute author path')) throw new Error('Catalogue requests a prohibited or unsupported finding kind');
    return [{ dependency, dependencyPath: file.path, path: prefix === '.' ? file.path : `${prefix}/${file.path}`, sha256: file.sha256 }];
  });
}
export async function generateVendorPathReviews(options: { sourceRoot: string; dependencyRoot: string; files: readonly SupplierReviewInput[]; reason: string; protectedRoots?: readonly string[]; signal?: AbortSignal }) {
  const { signal } = options;
  if (!Array.isArray(options.files) || !options.files.length || options.files.length > MAX_VENDOR_REVIEW_FILES) throw new Error('Review input must contain 1 to 4096 exact files');
  const depFile = path.join(options.sourceRoot, 'deps.json'), lockFile = path.join(options.sourceRoot, 'deps.lock.json');
  const meta = await Promise.all([depFile, lockFile].map(async file => ({ file, hash: await digest(file, signal) })));
  const declarations = JSON.parse(await fs.readFile(depFile, 'utf8')), pins = JSON.parse(await fs.readFile(lockFile, 'utf8'));
  const sources = Array.isArray(declarations) ? declarations : declarations.sources;
  const roots = [os.homedir(), process.cwd(), options.sourceRoot, options.dependencyRoot, ...options.protectedRoots ?? []];
  for (const root of [...roots]) { const real = await fs.realpath(root).catch(() => undefined); if (real) roots.push(real); }
  const files: VendorPathException[] = [], audit: { review: VendorPathException; occurrences: UpstreamPathFinding[] }[] = [], seen = new Set<string>();
  for (const input of options.files) {
    signal?.throwIfAborted();
    if (!input || Object.keys(input).length < 3 || Object.keys(input).length > 4 || !Object.keys(input).every(k => ['dependency', 'dependencyPath', 'path', 'sha256'].includes(k)) || input.sha256 !== undefined && (typeof input.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(input.sha256))) throw new Error('Invalid supplier review input mapping');
    // Reuse declaration validation before resolving any filesystem operand.
    parseVendorPathExceptions({ version: 1, files: [{ ...input, sha256: '0'.repeat(64), findings: { count: 1, sha256: '0'.repeat(64) }, reason: options.reason }] });
    runtimePortableFile(input.dependencyPath);
    if (seen.has(input.path.toLowerCase())) throw new Error('Duplicate supplier review input destination'); seen.add(input.path.toLowerCase());
    const matches = sources?.filter((s: any) => s.id === input.dependency);
    if (matches?.length !== 1 || !['dir', 'archive'].includes(matches[0].kind)) throw new Error('Supplier review input has no unique dependency');
    portableFile(matches[0].dest);
    const source = path.join(options.dependencyRoot, matches[0].dest, input.dependencyPath), hash = await digest(source, signal);
    if (input.sha256 !== undefined && input.sha256 !== hash) throw new Error('Supplier catalogue hash does not match the independently pinned file');
    if (!Object.hasOwn(pins, `${matches[0].dest}/${input.dependencyPath}`) || pins[`${matches[0].dest}/${input.dependencyPath}`] !== hash) throw new Error('Supplier review generator requires an independent matching per-file pin');
    const scan = await scanDeliveryFile(source, input.path, true, signal, true, roots);
    if (scan.marker || scan.sensitive || scan.protectedAuthor) throw new Error(`Protected finding in ${input.path}; cannot generate an upstream path review`);
    if (await digest(source, signal) !== hash) throw new Error('Supplier bytes changed during review generation');
    if (!scan.paths.length) continue; // Clean files never get stale exception records.
    const review = { ...input, sha256: hash, findings: summarizePathFindings(scan.paths), reason: options.reason };
    files.push(review); audit.push({ review, occurrences: scan.paths });
  }
  for (const input of meta) if (await digest(input.file, signal) !== input.hash) throw new Error('Supplier pins/declaration changed during review generation');
  const declaration = files.length ? parseVendorPathExceptions({ version: 1, files })! : null;
  return { declaration, audit: { version: 1, status: 'candidate-requires-repository-review', files: audit } };
}

export async function vendorPathReviewCli(argv: string[]) {
  const usage = 'node packages/control-panel/src/vendor-path-review-generator.ts --owner <plugin-root> --dependencies <dependency-root> (--files <mapping.json> | --catalog <findings.json> --dependency <id> [--prefix <payload-destination>]) --reason <review-reason> --out <new-declaration.json> --audit <new-audit.json> [--protect <author-root>]';
  if (argv.length === 1 && argv[0] === '--help') { console.log(usage); return; }
  const args = new Map<string, string>(), protect: string[] = [];
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i], value = argv[i + 1];
    if (!['--owner', '--dependencies', '--files', '--catalog', '--dependency', '--prefix', '--reason', '--out', '--audit', '--protect'].includes(key) || !value || value.startsWith('--') || key !== '--protect' && args.has(key)) throw new Error(usage);
    if (key === '--protect') protect.push(path.resolve(value)); else args.set(key, value);
  }
  for (const key of ['--owner', '--dependencies', '--reason', '--out', '--audit']) if (!args.has(key)) throw new Error(usage);
  if (args.has('--files') === args.has('--catalog') || args.has('--catalog') && !args.has('--dependency') || args.has('--files') && (args.has('--dependency') || args.has('--prefix'))) throw new Error(usage);
  const mapping = await plainPath((args.get('--files') ?? args.get('--catalog'))!);
  if ((await fs.stat(mapping)).size > MAX_VENDOR_REVIEW_BYTES) throw new Error('Oversized supplier review input mapping');
  const input = JSON.parse(await fs.readFile(mapping, 'utf8'));
  const files = args.has('--catalog') ? reviewInputsFromCatalog(input, args.get('--dependency')!, args.get('--prefix')) : (() => {
    if (!input || input.version !== 1 || !Array.isArray(input.files) || Object.keys(input).some(k => !['version', 'files'].includes(k))) throw new Error('Invalid supplier review mapping version');
    return input.files as SupplierReviewInput[];
  })();
  const result = await generateVendorPathReviews({ sourceRoot: path.resolve(args.get('--owner')!), dependencyRoot: path.resolve(args.get('--dependencies')!), files, reason: args.get('--reason')!, protectedRoots: protect });
  if (!result.declaration) throw new Error('No upstream path findings; no exception declaration is needed');
  const out = await plainPath(args.get('--out')!, true), audit = await plainPath(args.get('--audit')!, true);
  if (out.toLowerCase() === audit.toLowerCase()) throw new Error('Declaration and audit must be separate new files');
  await fs.writeFile(audit, JSON.stringify(result.audit, null, 2) + '\n', { flag: 'wx' });
  try { await fs.writeFile(out, JSON.stringify(result.declaration, null, 2) + '\n', { flag: 'wx' }); }
  catch (error) { await fs.unlink(audit); throw error; }
  console.log(`Generated ${result.declaration.files.length} file reviews and ${result.declaration.files.reduce((n, f) => n + f.findings.count, 0)} exact path findings. Repository review is required; pins were not changed.`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  vendorPathReviewCli(process.argv.slice(2)).catch(error => { console.error((error as Error).message); process.exitCode = 1; });
}
