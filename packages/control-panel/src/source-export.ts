import fs from 'node:fs/promises';
import path from 'node:path';
import { prepareSourceDelivery, type SourceDeliveryOptions, type StagedSourceTree } from './source-staging.ts';
import { assertPackageDestination, plainPath, stagedContentFingerprint } from './package-content.ts';
import { archiveVerifiedFolder, withTargetAccess } from './target-access.ts';

/** Format-only source target: never reads author source paths or changes its verified input. */
export async function archiveSourceDelivery(tree: StagedSourceTree, out: string, workDir: string, log: (message: string) => void) {
  await assertPackageDestination(out, [tree.root]); await assertPackageDestination(workDir, [tree.root]);
  if (await stagedContentFingerprint(tree.root) !== tree.fingerprint) throw new Error('Source tree changed before target execution');
  return withTargetAccess('source', tree.root, [out, workDir], async () => {
    log('pipeline: target source');
    await fs.mkdir(out, { recursive: true }); await fs.mkdir(workDir, { recursive: true });
    const generation = await fs.mkdtemp(path.join(workDir, 'source-'));
    const temporary = path.join(generation, 'source.zip');
    // Named after the app; the exclusive generation suffix keeps every export, including equal app versions.
    const file = path.join(out, `${tree.name}-${path.basename(generation).slice('source-'.length)}.zip`);
    await archiveVerifiedFolder(tree.root, temporary);
    if (await stagedContentFingerprint(tree.root) !== tree.fingerprint) throw new Error('Source tree changed during archive creation');
    await plainPath(temporary); await plainPath(file, true);
    await fs.link(temporary, file); await fs.unlink(temporary);
    log(`source export: ${file}`);
    return { file, sizeBytes: (await fs.stat(file)).size };
  });
}

export async function exportSource(options: SourceDeliveryOptions, folder: string, out: string, workDir: string) {
  const tree = await prepareSourceDelivery({ ...options, outputFolders: [...options.outputFolders ?? [], out, workDir] }, folder);
  return archiveSourceDelivery(tree, out, workDir, options.log);
}
