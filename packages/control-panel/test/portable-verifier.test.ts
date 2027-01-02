import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { PORTABLE_VERIFIER, PORTABLE_VERIFIER_FILES } from '../src/portable-scan.ts';
import { REPO } from '../src/env.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

/**
 * A host receipt records the key its runtime's portable verification used (portableVerificationKey: PORTABLE_VERIFIER,
 * the roots and the reviewed supplier hashes), and a later verification skips files of that runtime with the same path
 * and bytes under an equal key. So a change to the rules must change the key. When one of PORTABLE_VERIFIER_FILES
 * changes, this test fails until its author decides:
 * - a file's verdict could differ (what is searched, the windows, the decodings, the matcher, the marker scan's path
 *   finding): raise PORTABLE_VERIFIER in portable-scan.ts, which makes every recorded verification stale once, and
 *   record the new number and hash here;
 * - it cannot: record the new hash here, with a note why.
 *
 * Verifier 1 (host-verification-fast): the rules as they were when verified files started to be reused; the windows
 * moved to portable-scan-worker.ts unchanged.
 * Verifier 2: binary UNC boundaries can change a native file's path verdict. Track the new Radiance parser
 * alongside its caller so the shared scanner's rule inputs stay covered.
 * Keep verifier 2 for the UTF-16 alignment fix: copying the same bytes changes no completed verdict,
 * and an interrupted scan could not record a verdict for reuse.
 * Keep verifier 2 for the pinned vendor scan options: the portable verifier never passes them, so no verdict changes.
 * Verifier 3: the marker scan also finds the build tool's short name on its own, so a native file can newly be marked.
 * Hash refreshed, verifier kept at 3: the pool's worker error handler only wraps a non-Error value in an Error for the @types/node 26 typing; no verdict changes.
 * Verifier 4: a reviewed supplier file passes only by the exact offset, encoding and text digest of each credential-format match it holds (no longer by "it holds some"), so a file that held a different literal can newly be blocked. The shared supplier rule in delivery-gates.ts is tracked with the scanner it is applied through. The same version keeps its hash refreshed for a cap of 64 on the credential-format matches one scan lists: a file past it fails closed, and every reviewed supplier file lists at most four.
 * Hash refreshed, verifier kept at 4: portableVerificationKey documents its parameters (supplier records, reviewed table, verifier), which default to the current ones; no verdict changes.
 * Verifier 5: the merged author-root backstop can change which protected roots reach the supplier scan of a reviewed file, so a receipt verified by 4 could hold a verdict the joined rules change.
 * Hash refreshed, verifier kept at 3: delivery-scan.ts's exception for generated regex character classes applies to text files only, and the author-root backstop (its new generic input/inputs component and two-part rule) runs only in detailed or pinned scans; a portable verdict scans .exe and .dll files as binary with neither, except the reviewed FFmpeg supplier files, which portableFileLeaks scans in detail with the protected roots (verifier 4 and 5 above), so that change alone alters no verdict.
 */
const RECORDED = { verifier: 5, files: '673ae106288008d3163fbd65753df1cfe4fa6f54f9197003c51a08f8735e34f3' };

async function verifierFilesHash(repo: string): Promise<string> {
  const hash = createHash('sha256').update('portable-verifier-files\0');
  for (const relative of PORTABLE_VERIFIER_FILES) hash.update(relative).update('\0').update((await fs.readFile(path.join(repo, relative), 'utf8')).replace(/\r\n/g, '\n')).update('\0');
  return hash.digest('hex');
}

test('the portable verifier version and the hash of its rule files were decided together', async () => {
  const current = await verifierFilesHash(REPO);
  assert.equal(PORTABLE_VERIFIER, RECORDED.verifier, 'PORTABLE_VERIFIER changed: record the new number and the files hash in this test');
  assert.equal(current, RECORDED.files, `A portable verifier rule file changed (${PORTABLE_VERIFIER_FILES.join(', ')}). Raise PORTABLE_VERIFIER if a verdict could differ; then record files: '${current}' here with a note.`);
});

test('the verifier hash ignores checkout line endings and changes with any rule file', async t => {
  const copy = await temporaryDirectory(t, { prefix: 'verifier' });
  for (const relative of PORTABLE_VERIFIER_FILES) {
    await fs.mkdir(path.dirname(path.join(copy, relative)), { recursive: true });
    await fs.writeFile(path.join(copy, relative), (await fs.readFile(path.join(REPO, relative), 'utf8')).replace(/\r?\n/g, '\r\n'));
  }
  assert.equal(await verifierFilesHash(copy), await verifierFilesHash(REPO));
  for (const relative of PORTABLE_VERIFIER_FILES) {
    const original = await fs.readFile(path.join(copy, relative));
    await fs.appendFile(path.join(copy, relative), '// changed\n');
    assert.notEqual(await verifierFilesHash(copy), await verifierFilesHash(REPO), relative);
    await fs.writeFile(path.join(copy, relative), original);
  }
});
