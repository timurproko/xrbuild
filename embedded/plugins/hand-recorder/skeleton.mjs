/** The 21 joints' connections, the same topology the app's hand display draws. */
export const HAND_BONES = Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]]);
const KEEP = 48;
const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const round = v => Math.round(v * 10000) / 10000;

/** A hand is visible when it carries all 21 joints with a positive score each. */
const visible = hand => hand.k.length === 21 && hand.s > 0 && hand.k.some(point => point);
const quality = frame => frame.hands.filter(visible).reduce((sum, hand) => sum + hand.s, 0);

/**
 * Evenly spaced skeleton poses of one take, read in one pass of the take's own reader, and the index of the clearest one.
 * The clearest pose is the best-seen frame nearest the middle of the take, never just the first; with no visible hand
 * in any frame there is no poster at all.
 */
export async function sampleSkeleton(reader, { keep = KEEP } = {}) {
  let frames = [], stride = 1, seen = 0;
  const trackIds = reader.tracks.filter(track => track.kind === 'hands' || track.kind === 'webxr-hands').map(track => track.trackId);
  if (!trackIds.length) return { durationMs: reader.header.durationMs, bones: HAND_BONES, frames: [], poster: null };
  for await (const event of reader.events({ trackIds })) {
    const sample = event.data?.sample, frame = sample?.frame;
    // A WebXR joint has no confidence, so `s` is the share of its 21 joints the page reported as valid; an invalid joint is null.
    if (event.data?.type === 'webxr-hands' && sample) {
      if (seen++ % stride) continue;
      frames.push({ t: event.offsetMs, hands: sample.hands.map(hand => ({ handedness: hand.handedness, k: hand.joints.map(j => j.valid ? j.position.map(round) : null), s: round(hand.joints.filter(j => j.valid).length / hand.joints.length) })) });
    } else {
      if (event.data?.type !== 'publication' || !frame) continue;
      if (seen++ % stride) continue;
      frames.push({ t: event.offsetMs, hands: frame.hands.map(hand => ({ handedness: hand.handedness, k: hand.keypoints.map(p => p.map(round)), s: round(mean(hand.scores)) })) });
    }
    // Halve the sample whenever it doubles, so the read stays bounded for a take of any length.
    if (frames.length >= keep * 2) { frames = frames.filter((_, index) => index % 2 === 0); stride *= 2; }
  }
  if (frames.length > keep) { const step = (frames.length - 1) / (keep - 1); frames = Array.from({ length: keep }, (_, index) => frames[Math.round(index * step)]); }
  return { durationMs: reader.header.durationMs, bones: HAND_BONES, frames, poster: posterIndex(frames) };
}

/** The index of the best-seen frame nearest the middle of the take (`endMs`, by default the last frame), or null with no visible hand. */
export function posterIndex(frames, endMs = frames.at(-1)?.t ?? 0) {
  let poster = null;
  const middle = endMs / 2;
  for (let index = 0; index < frames.length; index++) {
    const score = quality(frames[index]);
    if (score <= 0) continue;
    if (poster === null || score > quality(frames[poster]) + 1e-9 || Math.abs(score - quality(frames[poster])) <= 1e-9 && Math.abs(frames[index].t - middle) < Math.abs(frames[poster].t - middle)) poster = index;
  }
  return poster;
}
export const frameQuality = quality;
