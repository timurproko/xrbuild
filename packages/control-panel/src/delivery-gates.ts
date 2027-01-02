import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { digest, entriesFingerprint, inPool, plainPath, runtimePortableFile, withPathPass } from './package-content.ts';
import { peImports, systemLibrary } from './pe-imports.ts';
import { scanDeliveryFile, containsDeliveryPath, namesBuildTool, type CredentialMatch, type PinnedVendorScan } from './delivery-scan.ts';
import { targetMachineConfigView } from './target-machine-paths.ts';
import { checkedVendorReviewContext, summarizePathFindings, type PathFindingSummary, type UpstreamPathFinding } from './vendor-path-reviews.ts';
import { checkedPrerequisiteResources } from './prerequisite-resources.ts';
import { archivedMeshFiles, rangeDigest, MESH_ARCHIVE, type ArchivedMeshFile } from './mesh-archive.ts';
export { HOST_IMAGE } from './delivery-scan.ts';
import type { ProgressSink } from './progress-report.ts';
import { privateSigningPath } from './private-signing-path.ts';
import { scanOnWorker, WORKER_BYTES } from './byte-workers.ts';

export interface DeliveryFinding { path: string; reason: string; severity?: 'warning' }
export class DeliveryGateError extends Error {
  readonly findings: DeliveryFinding[];
  constructor(findings: DeliveryFinding[]) {
    super(findings.map(f => `${f.path}: ${f.reason}`).join('\n'));
    this.name = 'DeliveryGateError'; this.findings = findings;
  }
}
// The pinned public CEF 151 archive ships upstream build paths and platform filesystem constants.
// Compatibility remains unchanged; plugin reviews do NOT inherit this whole-file path exception.
export const REVIEWED_RUNTIME_PATH_HASHES: Readonly<Record<string, string>> = Object.freeze({
  'runtime/libcef.dll': '5f2ffb8f622bfb50caeb565d0e3ce205a4a64af95a8e3e4d34bf71f94d2650bf',
  'runtime/dxil.dll': '0850398076e9e30cd9ac28fc7d56a7d350ea755b0f3b6b2fc8f35a930888c845',
});

/**
 * A reviewed supplier file: one member of a pinned supplier archive, admitted by its exact bytes AND its exact detailed
 * scan (finding count and digest as summarizePathFindings writes them, and each credential-format match by offset,
 * encoding and the digest of its text, every one an inert header literal of a key parser). Any other finding or match, a protected author or build root, or a build-tool marker rejects it; no authored file qualifies.
 */
export interface ReviewedSupplierFile { sha256: string; archive: string; member: string; findings: PathFindingSummary; credentials: readonly CredentialMatch[]; reason: string }
const FFMPEG_ARCHIVE = 'BtbN ffmpeg-n9.1-70-g8012bd6348-win64-lgpl-shared-9.1, release autobuild-2026-12-31-12-43, zip sha256 c673ee8c24b61fcbbd7dba23e7f18a30dd4087f995c728b647ad2e4f2faab6bb';
export const REVIEWED_SUPPLIER_FILES: Readonly<Record<string, ReviewedSupplierFile>> = Object.freeze({
  'runtime/avcodec-63.dll': { sha256: 'c4286196853fbd55705f903f891b14a2cbb5257a934a998701940fe86b49a8dc', archive: FFMPEG_ARCHIVE, member: 'bin/avcodec-63.dll',
    findings: { count: 1, sha256: '14c34f807fc061a6dacd70b6f163d88d14b12d392d4f8c11a63d0376ee4f2672' },
    credentials: [{ offset: 86545336, encoding: 'latin1', sha256: 'dec643eed02d96980d7003df682d77b28a23f90a6d2a0961886c8953c2e8cb4e' }],
    reason: 'One lookup-table byte run that reads as a drive path; the credential match is the ENCRYPTED PRIVATE KEY header literal of its PEM parser, followed by an error message.' },
  'runtime/avformat-63.dll': { sha256: '693514b79f83f68209ead97d971e90af1198467be3943bef0b6c5944a9ff3da3', archive: FFMPEG_ARCHIVE, member: 'bin/avformat-63.dll',
    findings: { count: 4, sha256: 'cd163ac6725ed516470b563355910fad62dfe93295e3d6024df01acff9cc8cce' },
    credentials: [
      { offset: 21505392, encoding: 'latin1', sha256: '8bcac7908eb950419537b91e19adc83ce2c9cbfdacf4f81157fdadfec11f7017' },
      { offset: 21505424, encoding: 'latin1', sha256: '33ea101ddbe7c33be8f143a2779736d0264a4f4c8f323331a4aa9a1f72d8ab2a' },
      { offset: 21506352, encoding: 'latin1', sha256: '03d104c669e3c7b6be7f989db8b12c8b910d3be8c1e2a73c9369d3cc0ba803b5' },
      { offset: 21510944, encoding: 'latin1', sha256: '03d104c669e3c7b6be7f989db8b12c8b910d3be8c1e2a73c9369d3cc0ba803b5' }],
    reason: 'A lookup-table byte run and the default SSH configuration paths of the SFTP protocol; the credential matches are the RSA, EC and OPENSSH PRIVATE KEY header literals of its key parser, each followed by a label or an error message.' },
  'runtime/avfilter-12.dll': { sha256: '77e6d845e00173adeb38d2cca3dd3ef6478edbf92310c8f7ec68c7f64ef39b6d', archive: FFMPEG_ARCHIVE, member: 'bin/avfilter-12.dll',
    findings: { count: 1, sha256: '0a5d9827ba035677452111a7daaa37b150fc86605942cc09c5dc86131c68b4d6' }, credentials: [],
    reason: 'One lookup-table byte run that reads as a drive path.' },
});
/** The supplier record for a staged runtime file, only while its bytes are the reviewed ones. */
export function reviewedSupplierFile(relative: string, hash: string | undefined, records: Readonly<Record<string, ReviewedSupplierFile>> = REVIEWED_SUPPLIER_FILES): ReviewedSupplierFile | undefined {
  const record = records[relative.replace(/^native\//, 'runtime/')];
  return record && record.sha256 === hash ? record : undefined;
}
/** A detailed scan of the reviewed bytes must reproduce the record exactly. */
export function supplierScanMatches(record: ReviewedSupplierFile, leaks: { paths: readonly UpstreamPathFinding[]; credentials: readonly CredentialMatch[]; credentialsOverflow?: boolean; marker: boolean; protectedAuthor: boolean }): boolean {
  const found = summarizePathFindings(leaks.paths);
  return found.count === record.findings.count && found.sha256 === record.findings.sha256 && JSON.stringify(leaks.credentials) === JSON.stringify(record.credentials) && !leaks.credentialsOverflow && !leaks.marker && !leaks.protectedAuthor;
}

/**
 * NVIDIA's TensorRT 10.16.1.11 runtime files, pinned by SHA-256 and file name; they ship in builds that select TensorRT.
 * nvinfer_10.dll is too large for the author-path inventory; the GPU builder resource contains the letters of the
 * product-name marker by chance. Our own files never qualify, and no other bytes do: any other hash is scanned in full.
 */
export const PINNED_VENDOR_SCANS: Readonly<Record<string, { name: string; scan: PinnedVendorScan }>> = Object.freeze({
  'd952ff9cfc9d6a0f7f545fdc38a2122eda3de1042658e6973d96bad93d280510': { name: 'nvinfer_10.dll', scan: { pathInventory: true } },
  'd97cf6c3a0ef02c277970aa5b0aa605852eb762d501431006fb71f21dcbef2d5': { name: 'nvinfer_builder_resource_sm89_10.dll', scan: { marker: true } },
});
// Exact path findings from the public, pinned FunctionGemma graph and Transformers/ONNX Web runtimes.
const VOICE_PATH_REVIEWS: Readonly<Record<string, { sha256: string; findings: { count: number; sha256: string } }>> = Object.freeze({
  'app/voice-assets/commands-model/onnx-community/functiongemma-270m-it-ONNX/resolve/main/onnx/model_fp16.onnx': { sha256: '16bf5d6e9249e11e52306a3dc7fc8a9b2e85eac1a7e3f9e884614d4eb6465b4c', findings: { count: 1, sha256: 'd856a6f4c583417128ea1493c84719d81d7cb5959253736aad51a30d1e5bc272' } },
  'app/voice-assets/commands-runtime/@huggingface/transformers@4.4.0/dist/transformers.web.min.js': { sha256: '7e3daf9b01dc987c4470fb3809d1553601a20c55b1c555dca0640f1dccd42fd1', findings: { count: 14, sha256: 'e2f0deaddeaa3329ed629e0e01def7f49afd2b4d486265afad49267c6e65e1c2' } },
  'app/voice-assets/commands-runtime/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.mjs': { sha256: '59cf781530e1a16df2a291d78798e3ec1152467edaec402d6f9599d85047c302', findings: { count: 1, sha256: '7d999791a88bba670b5493a7e590daa7b952b4771674afeddfa028c7d5098a67' } },
  'app/voice-assets/commands-runtime/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.wasm': { sha256: 'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec', findings: { count: 670, sha256: '143988fc1328576d95bb63c38269e9d5a6a61be2356028df4f208acdb5378176' } },
  'app/voice-assets/commands-runtime/onnxruntime-web@1.31.1/dist/ort.webgpu.bundle.min.mjs': { sha256: 'c90275ffcd0e74e8929f527840ce9339399bfd45f11a74887e4b81a893907b70', findings: { count: 1, sha256: '60ced3375c1d92f0343d4476233022a4d0ff594b53a24d72c77d9dd83f205ccf' } },
});
export function pinnedVoicePathReview(relative: string, hash: string | undefined) {
  const review = Object.hasOwn(VOICE_PATH_REVIEWS, relative) ? VOICE_PATH_REVIEWS[relative] : undefined;
  return review && review.sha256 === hash ? structuredClone(review) : undefined;
}

export function pinnedVendorScan(relative: string, hash: string | undefined): PinnedVendorScan | undefined {
  const pin = hash ? PINNED_VENDOR_SCANS[hash] : undefined;
  return pin && /^(?:native\/)?plugins\//.test(relative) && path.posix.basename(relative).toLowerCase() === pin.name ? pin.scan : undefined;
}

/** scanDeliveryFile, run on a file worker for a file or archive member above WORKER_BYTES. */
async function scanContent(file: string, relative: string, strict: boolean, signal: AbortSignal | undefined, detailed: boolean, protectedRoots: readonly string[], range?: ArchivedMeshFile, pinned?: PinnedVendorScan) {
  const size = range ? range.size : (await fs.stat(file)).size;
  if (size <= WORKER_BYTES) return scanDeliveryFile(file, relative, strict, signal, detailed, protectedRoots, range, pinned);
  return scanOnWorker({ file, relative, strict, detailed, protectedRoots: [...protectedRoots], range: range && { offset: range.offset, size: range.size }, pinned }, signal);
}
/** `progress` hears of each scanned file and its size, after its findings are recorded; display only. */
async function deliveryFindingsPass(root: string, declared: Readonly<Record<string, string>>, profile: 'package' | 'source' = 'package', signal?: AbortSignal, reviewContext?: object, resourceContext?: object, targetContext?: object, progress?: ProgressSink, entries?: Map<string, string>): Promise<DeliveryFinding[]> {
  const findings: DeliveryFinding[] = [], actual = new Set<string>(), consumed = new Set<string>();
  if (resourceContext && profile !== 'package') throw new Error('Prerequisite view authority is not valid for source exports');
  const resources = await checkedPrerequisiteResources(root, declared, resourceContext);
  const reviews = await checkedVendorReviewContext(root, declared, reviewContext, signal);
  // An archived mesh runtime is checked member by member, as the loose files it replaces; the archive itself only by hash.
  const archived = profile === 'package' ? await archivedMeshFiles(root, declared, signal) : null;
  // Walk first, in directory order, then inspect the files in a bounded pool and fold their findings back in walk order:
  // the same findings in the same order as one file at a time.
  type Step = { finding: DeliveryFinding } | { relative: string; file: string; member?: ArchivedMeshFile };
  const steps: Step[] = [];
  const visit = async (directory: string, prefix = '') => {
    await plainPath(directory);
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      signal?.throwIfAborted();
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name, file = path.join(directory, entry.name);
      if (privateSigningPath(relative) || /(?:^|\/)(?:secret\.json|[^/]*\.(?:keystore|jks))$/i.test(relative)) { steps.push({ finding: { path: relative, reason: 'private signing storage is not delivery content' } }); continue; }
      if (!entry.isDirectory()) { steps.push({ relative, file }); continue; }
      try { await plainPath(file); entries?.set(relative, 'd'); await visit(file, relative); }
      catch (error) { signal?.throwIfAborted(); steps.push({ finding: { path: relative, reason: (error as Error).message } }); }
    }
  };
  const inspect = async (relative: string, file: string, member?: ArchivedMeshFile) => {
    const findings: DeliveryFinding[] = [];
    let hash: string | undefined, used: string | undefined;
    try {
      await plainPath(file);
      const hashOf = () => member ? rangeDigest(file, member.offset, member.size, signal) : digest(file, signal);
      hash = await hashOf();
      const review = reviews.files.get(relative.toLowerCase());
      const voiceReview = profile === 'package' && !member ? pinnedVoicePathReview(relative, hash) : undefined;
      if (member) { if (hash !== member.hash) findings.push({ path: relative, reason: 'declared content changed' }); }
      else if (!Object.hasOwn(declared, relative)) findings.push({ path: relative, reason: 'undeclared file outside the closure' });
      else if (hash !== declared[relative]) findings.push({ path: relative, reason: 'declared content changed' });
      if (archived && relative === MESH_ARCHIVE) return { findings, hash, used, size: progress ? (await fs.stat(file)).size : 0 };
      const targetConfig = relative === 'config.json' && targetContext;
      const view = targetConfig ? await targetMachineConfigView(root, declared, await fs.readFile(file), targetConfig) : undefined;
      const pinned = member ? undefined : pinnedVendorScan(relative, hash);
      const supplier = review || member ? undefined : reviewedSupplierFile(relative, hash);
      const roots = voiceReview ? [os.homedir(), process.cwd(), root, ...reviews.protectedRoots] : review || pinned || supplier ? reviews.protectedRoots : [];
      const leaks = await scanContent(file, relative, profile === 'source' || !!review, signal, !!review || !!voiceReview || !!targetConfig || !!supplier, roots, member, pinned);
      if (pinned && (leaks.protectedAuthor || leaks.sensitive)) findings.push({ path: relative, reason: 'protected author path or credential content in a pinned vendor file' });
      if (targetConfig && leaks.sensitive) findings.push({ path: relative, reason: 'credential or private-key content in configuration' });
      if (targetConfig) await targetMachineConfigView(root, declared, await fs.readFile(file), targetConfig);
      if (resources.has(relative) && (leaks.author || leaks.sensitive || leaks.protectedAuthor)) findings.push({ path: relative, reason: 'unsafe core prerequisite resource content' });
      if (leaks.marker) {
        const base = profile === 'source' ? 'build-tool marker (source exports have no branding exceptions)' : 'build-tool marker (packages have no branding exceptions)';
        // A marker in the name is often a file left behind by a rename: say how to clear it.
        const named = namesBuildTool(path.posix.basename(relative));
        findings.push({ path: relative, reason: named ? `${base}; the marker is in the file name: rename the file, or remove it if it is a leftover of an earlier build` : base });
      }
      let reviewed = false;
      const pathReview = review ?? voiceReview;
      if (pathReview) {
        if (review) used = relative.toLowerCase();
        runtimePortableFile(relative);
        const summary = summarizePathFindings(leaks.paths);
        if (hash !== pathReview.sha256 || await hashOf() !== pathReview.sha256 || summary.count !== pathReview.findings.count || summary.sha256 !== pathReview.findings.sha256) findings.push({ path: relative, reason: 'reviewed upstream path hash or exact finding set does not match' });
        else reviewed = true;
        if (leaks.protectedAuthor) { reviewed = false; findings.push({ path: relative, reason: 'protected author path cannot be reviewed as upstream' }); }
        if (leaks.sensitive) findings.push({ path: relative, reason: 'credential or private-key content cannot be reviewed as upstream' });
      }
      if (supplier && !supplierScanMatches(supplier, leaks)) findings.push({ path: relative, reason: 'reviewed supplier file no longer matches its recorded findings' });
      const builtIn = !review && (REVIEWED_RUNTIME_PATH_HASHES[relative.replace(/^native\//, 'runtime/')] === hash || !!pinned?.pathInventory || !!supplier);
      if ((view === undefined ? leaks.author : containsDeliveryPath(view)) && !reviewed && !builtIn) findings.push({ path: relative, reason: 'absolute author path' });
      if (/^(?:native\/)?plugins\//.test(relative) && /\.dll$/i.test(relative)) {
        try {
          for (const name of peImports(await fs.readFile(file))) {
            const candidates = [`${path.posix.dirname(relative)}/${name}`, `${profile === 'source' ? 'native' : 'runtime'}/${name}`].map(file => file.toLowerCase());
            if (!systemLibrary(name) && !Object.keys(declared).some(file => candidates.includes(file.toLowerCase()))) findings.push({ path: relative, reason: `unresolved library import ${name} (own folder, runtime or operating system required)` });
          }
        } catch (error) { findings.push({ path: relative, reason: (error as Error).message }); }
      }
    } catch (error) { signal?.throwIfAborted(); findings.push({ path: relative, reason: (error as Error).message }); }
    const size = member ? member.size : progress ? await fs.stat(file).then(stat => stat.size, () => 0) : 0;
    return { findings, hash, used, size };
  };
  await visit(root);
  if (archived) for (const [relative, member] of archived) steps.push({ relative, file: member.archive, member });
  const files = steps.flatMap(step => 'file' in step ? [step] : []);
  const inspected = await inPool(files, item => inspect(item.relative, item.file, item.member), signal, (result, index) => progress?.add(result.size, files[index].relative));
  let next = 0;
  for (const step of steps) {
    if ('finding' in step) { findings.push(step.finding); continue; }
    const result = inspected[next++];
    actual.add(step.relative);
    if (result.hash !== undefined && !step.member) entries?.set(step.relative, result.hash);
    if (result.used) consumed.add(result.used);
    findings.push(...result.findings);
  }
  for (const file of Object.keys(declared)) if (!actual.has(file)) findings.push({ path: file, reason: 'missing declared file' });
  for (const file of reviews.files.keys()) if (!consumed.has(file)) findings.push({ path: file, reason: 'unused reviewed upstream path exception' });
  // Recheck the resolver inputs after scanning too: no pin/source replacement during a long scan.
  await checkedVendorReviewContext(root, declared, reviewContext, signal);
  await checkedPrerequisiteResources(root, declared, resourceContext);
  return findings;
}
export function deliveryFindings(...args: Parameters<typeof deliveryFindingsPass>) { return withPathPass(() => deliveryFindingsPass(...args)); }
/**
 * Passes the tree or throws its blocking findings. Returns the tree's fingerprint, as `stagedContentFingerprint` computes it,
 * built from the declared inventory and the directories this walk found: every file matched its declared SHA-256 and no
 * file was missing or undeclared, so a file changed after this gate read it no longer matches the fingerprint.
 */
export async function verifyDelivery(root: string, declared: Readonly<Record<string, string>>, log: (message: string) => void = () => {}, profile: 'package' | 'source' = 'package', signal?: AbortSignal, reviewContext?: object, resourceContext?: object, targetContext?: object, progress?: ProgressSink): Promise<string> {
  const entries = new Map<string, string>();
  const findings = await deliveryFindings(root, declared, profile, signal, reviewContext, resourceContext, targetContext, progress, entries);
  for (const warning of findings.filter(finding => finding.severity === 'warning')) log(`warning: ${warning.path}: ${warning.reason}`);
  const blocking = findings.filter(finding => finding.severity !== 'warning');
  if (blocking.length) throw new DeliveryGateError(blocking);
  for (const [relative, value] of entries) if (value !== 'd' && value !== declared[relative]) throw new DeliveryGateError([{ path: relative, reason: 'declared content changed' }]);
  return entriesFingerprint(entries);
}
