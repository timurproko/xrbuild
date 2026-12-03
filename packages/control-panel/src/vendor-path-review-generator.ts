// Explicit author operation, never run by Build. Output is a review candidate, not an approval.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { digest, plainPath, portableFile, runtimePortableFile } from './package-content.ts';
import { scanDeliveryFile } from './delivery-scan.ts';
import { parseVendorPathExceptions, summarizePathFindings, type VendorPathException, type UpstreamPathFinding } from './vendor-path-reviews.ts';

export interface SupplierReviewInput { dependency: string; dependencyPath: string; path: string }
export async function generateVendorPathReviews(options: { sourceRoot: string; dependencyRoot: string; files: readonly SupplierReviewInput[]; reason: string; protectedRoots?: readonly string[]; signal?: AbortSignal }) {
  const { signal } = options;
  if (!Array.isArray(options.files) || !options.files.length || options.files.length > 256) throw new Error('Review input must contain 1 to 256 exact files; split larger inventories by selected payload');
  const depFile = path.join(options.sourceRoot, 'deps.json'), lockFile = path.join(options.sourceRoot, 'deps.lock.json');
  const meta = await Promise.all([depFile, lockFile].map(async file => ({ file, hash: await digest(file, signal) })));
  const declarations = JSON.parse(await fs.readFile(depFile, 'utf8')), pins = JSON.parse(await fs.readFile(lockFile, 'utf8'));
  const sources = Array.isArray(declarations) ? declarations : declarations.sources;
  const roots = [os.homedir(), process.cwd(), options.sourceRoot, options.dependencyRoot, ...options.protectedRoots ?? []];
  for (const root of [...roots]) { const real = await fs.realpath(root).catch(() => undefined); if (real) roots.push(real); }
  const files: VendorPathException[] = [], audit: { review: VendorPathException; occurrences: UpstreamPathFinding[] }[] = [], seen = new Set<string>();
  for (const input of options.files) {
    signal?.throwIfAborted();
    if (!input || Object.keys(input).length !== 3 || !Object.keys(input).every(k => ['dependency', 'dependencyPath', 'path'].includes(k))) throw new Error('Invalid supplier review input mapping');
    // Reuse declaration validation before resolving any filesystem operand.
    parseVendorPathExceptions({ version: 1, files: [{ ...input, sha256: '0'.repeat(64), findings: { count: 1, sha256: '0'.repeat(64) }, reason: options.reason }] });
    runtimePortableFile(input.dependencyPath);
    if (seen.has(input.path.toLowerCase())) throw new Error('Duplicate supplier review input destination'); seen.add(input.path.toLowerCase());
    const matches = sources?.filter((s: any) => s.id === input.dependency);
    if (matches?.length !== 1 || !['dir', 'archive'].includes(matches[0].kind)) throw new Error('Supplier review input has no unique dependency');
    portableFile(matches[0].dest);
    const source = path.join(options.dependencyRoot, matches[0].dest, input.dependencyPath), hash = await digest(source, signal);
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
  const usage = 'node packages/control-panel/src/vendor-path-review-generator.ts --owner <plugin-root> --dependencies <dependency-root> --files <mapping.json> --reason <review-reason> --out <new-declaration.json> --audit <new-audit.json> [--protect <author-root>]';
  if (argv.length === 1 && argv[0] === '--help') { console.log(usage); return; }
  const args = new Map<string, string>(), protect: string[] = [];
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i], value = argv[i + 1];
    if (!['--owner', '--dependencies', '--files', '--reason', '--out', '--audit', '--protect'].includes(key) || !value || value.startsWith('--') || key !== '--protect' && args.has(key)) throw new Error(usage);
    if (key === '--protect') protect.push(path.resolve(value)); else args.set(key, value);
  }
  for (const key of ['--owner', '--dependencies', '--files', '--reason', '--out', '--audit']) if (!args.has(key)) throw new Error(usage);
  const mapping = await plainPath(args.get('--files')!);
  if ((await fs.stat(mapping)).size > 65536) throw new Error('Oversized supplier review input mapping');
  const input = JSON.parse(await fs.readFile(mapping, 'utf8'));
  if (!input || input.version !== 1 || !Array.isArray(input.files) || Object.keys(input).some(k => !['version', 'files'].includes(k))) throw new Error('Invalid supplier review mapping version');
  const result = await generateVendorPathReviews({ sourceRoot: path.resolve(args.get('--owner')!), dependencyRoot: path.resolve(args.get('--dependencies')!), files: input.files, reason: args.get('--reason')!, protectedRoots: protect });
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
