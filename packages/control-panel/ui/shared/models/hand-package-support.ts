// Build-only CPU gate. Embed and correction never restrict mesh packageability.
// The Hands status pill and Run/Publish deliberately do not use this answer.
export interface HandPackageSupport { reason?: string | null }

export function handBuildReason({ usesHands, support }: { usesHands: boolean; support?: HandPackageSupport | null }): string | null {
  if (!usesHands) return null;
  if (!support) return 'Checking hand preset package support. Wait for the current preset before building.';
  return support.reason || null;
}
