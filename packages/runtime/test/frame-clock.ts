// Gestures debounce in capture time, so tests that push hand frames back to back need each frame to land a frame's
// time later. The clock keeps real elapsed time and only adds the frames a test steps through, so timers that wait in
// real time still do.
let skew = 0;
const real = performance.now.bind(performance);

export function installFrameClock(): void { performance.now = () => real() + skew; }

/** Moves the clock on by one frame (60 fps unless given). */
export function advanceFrame(ms = 1000 / 60): void { skew += ms; }
