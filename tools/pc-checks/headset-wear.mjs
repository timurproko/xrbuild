const LIMIT_SECONDS = 300;
const limits = { mode: 120, 'headset-package': 120 };
const instructions = 'You can take off the headset.';

export function headsetWear(check, instruction, play) {
  const seconds = limits[check] ?? LIMIT_SECONDS;
  const deadline = new AbortController(), signal = limits[check] ? deadline.signal : play ?? deadline.signal;
  const expired = new Error(`Headset wear limit reached (${seconds / 60} min); remaining observations were not measured.`);
  let timer = null, began = false, finished = false;
  return {
    signal,
    expired,
    get began() { return began; },
    begin() {
      signal.throwIfAborted();
      if (finished) throw new Error('The headset check already finished its wearer observations.');
      if (began) return;
      began = true;
      if (play && !limits[check]) return;
      timer = setTimeout(() => {
        instruction('Take off the headset. Wear limit reached.');
        deadline.abort(expired);
      }, seconds * 1000);
      timer.unref?.();
    },
    end() {
      if (!began || finished) return;
      finished = true;
      clearTimeout(timer);
      if (!deadline.signal.aborted) instruction(instructions);
    },
  };
}
