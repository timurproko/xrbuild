// Build-only gate. The Hands status pill and Run/Publish deliberately do not use this answer.
export function handBuildReason({ usesHands, embed = true, support }) {
  if (!usesHands) return null;
  if (!support) return 'Checking hand preset package support. Wait for the current preset before building.';
  return support.reason || (!embed ? support.onlineReason : null) || null;
}
