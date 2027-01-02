/** The 21 joints' connections, the same topology the app's hand display draws. */
export const HAND_BONES = Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]]);

/** A hand is visible when it carries all 21 joints with a positive score each. */
const visible = hand => hand.k.length === 21 && hand.s > 0 && hand.k.some(point => point);
const quality = frame => frame.hands.filter(visible).reduce((sum, hand) => sum + hand.s, 0);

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
