// Generic prepared payload generations reuse the checked receipt protocol, without launching a processor.
import path from 'node:path';
import type { HandMeshDeclaration } from './hand-mesh-contract.ts';
import { resolveMeshRuntime } from './hand-mesh-runtime.ts';
import { readPluginPayload } from './plugin-payload.ts';
import { readDeliveryJson, type DeliveryNode, type DeliveryOwner, type ResolvedDeliveryNode } from './delivery-prerequisites.ts';
import type { ProgressSink } from './progress-report.ts';

/** Setup uses this same passive descriptor when producing a generic generation receipt. */
export function deliveryRuntimeDeclaration(node: DeliveryNode): HandMeshDeclaration {
  if (!node.runtime) throw new Error('Prerequisite has no prepared runtime declaration');
  return { version: 2, id: node.id, label: node.label, runtime: { id: node.runtime.id, generation: node.runtime.generation },
    program: node.runtime.program, args: [], settingsVersion: 1, settings: [], capabilities: [], preparationTimeoutMs: 10000 };
}
export async function resolveDeclaredRuntime(owner: DeliveryOwner, node: DeliveryNode, dependencies: ReadonlyMap<string, ResolvedDeliveryNode>, signal?: AbortSignal, progress?: ProgressSink): Promise<ResolvedDeliveryNode> {
  const declaration = deliveryRuntimeDeclaration(node);
  const checked = await resolveMeshRuntime({ owner: owner.key, sourceRoot: owner.sourceRoot, declaration }, { verify: true, userRoot: owner.userRoot, signal });
  const payload = await readDeliveryJson(path.join(owner.sourceRoot, node.payload!));
  const notices = node.notices.map(id => dependencies.get(id.includes('/') ? id : `${owner.key}/${id}`)!.content);
  const content = await readPluginPayload(owner.bin, payload.value, owner, checked.cwd, { assetsOnly: true, verifiedRuntime: checked.verification, notices, signal, progress });
  return { content, generation: node.runtime!.generation, async verify() {
    await resolveMeshRuntime({ owner: owner.key, sourceRoot: owner.sourceRoot, declaration }, { verify: true, userRoot: owner.userRoot, signal });
  } };
}
