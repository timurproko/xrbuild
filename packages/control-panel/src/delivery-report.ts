// Neutral portable decisions and measured bytes; no author receipts, paths, credentials or estimates.
import fs from 'node:fs/promises';
import path from 'node:path';
import { digest, inPool, plainPath, withPathPass, type ContentPlan } from './package-content.ts';
import { deliveryHash, type DeliveryDecision, type DeliveryUse } from './delivery-prerequisites.ts';

export function logDeliveryDecisions(decisions: readonly DeliveryDecision[], log: (line: string) => void) {
  for (const d of decisions) log(`prerequisite ${d.id}: ${d.status} - ${d.reason}; ${d.files} files, ${d.status === 'excluded' ? '0 shipped bytes (inventory not measured)' : d.bytes === null ? 'bytes unavailable' : `${d.bytes} bytes`}${d.requires?.length ? `; requires ${d.requires.join(', ')}` : ''}${d.check ? `; ${d.check}; ${d.guidance}` : ''}`);
}
async function legacyDeliveryDecisionPass(id: string, label: string, reason: string, content: ContentPlan, generation?: string, signal?: AbortSignal): Promise<DeliveryDecision> {
  let bytes = 0;
  for (const f of content.files) { signal?.throwIfAborted(); bytes += (await fs.stat(await plainPath(f.source ?? path.join(content.root, f.relative)))).size; }
  return { id, label, status: 'included', reason, files: content.files.length, bytes, digest: deliveryHash(content.files.map(f => [f.relative, f.hash])), ...(generation ? { generation } : {}) };
}
export function legacyDeliveryDecision(...args: Parameters<typeof legacyDeliveryDecisionPass>) { return withPathPass(() => legacyDeliveryDecisionPass(...args)); }
async function portableClosureSummaryPass(root: string, files: Readonly<Record<string, string>>, decisions: readonly DeliveryDecision[], use: DeliveryUse, signal?: AbortSignal, preset?: { presetId: string; revision: string }) {
  let bytes = 0;
  const sizes = await inPool(Object.entries(files), async ([file, hash]) => {
    const source = await plainPath(path.join(root, file));
    if (await digest(source, signal) !== hash) throw new Error('Staged content changed before closure reporting');
    return (await fs.stat(source)).size;
  }, signal);
  for (const size of sizes) {
    bytes += size;
    if (!Number.isSafeInteger(bytes)) throw new Error('Closure byte count exceeds safe range');
  }
  // Totals intentionally exclude this summary itself, avoiding a self-referential inventory.
  return Object.freeze({ version: 1, context: use.context, hand: use.hand, mesh: use.mesh ? 'cpu' : 'none',
    ...(use.hand && preset ? { preset: { id: preset.presetId, revision: preset.revision } } : {}),
    decisions: structuredClone(decisions), inventoryDigest: deliveryHash(Object.entries(files).sort(([a], [b]) => a.localeCompare(b))),
    totals: { payloadFiles: Object.keys(files).length, payloadBytes: bytes, excludesSummary: true },
    measurements: { archiveBytes: null, installedBytes: null, peakDiskBytes: null } });
}
export function portableClosureSummary(...args: Parameters<typeof portableClosureSummaryPass>) { return withPathPass(() => portableClosureSummaryPass(...args)); }
