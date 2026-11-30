// Pausing a running app from the control panel: while paused, animation-frame callbacks are held and run again on
// resume. Covers an app's own requestAnimationFrame loop and renderer.setAnimationLoop (three.js schedules through
// window.requestAnimationFrame). The last drawn frame stays on screen.
type FrameWindow = Pick<typeof globalThis, 'requestAnimationFrame' | 'cancelAnimationFrame'>;

export interface FramePause {
  readonly paused: boolean;
  setPaused(paused: boolean): void;
  dispose(): void;
}

export function installFramePause(target: FrameWindow = globalThis): FramePause {
  const request = target.requestAnimationFrame.bind(target), cancel = target.cancelAnimationFrame.bind(target);
  let paused = false, next = -1;
  const held = new Map<number, FrameRequestCallback>(), scheduled = new Map<number, number>();
  target.requestAnimationFrame = (callback: FrameRequestCallback): number => {
    const id = next--;
    scheduled.set(id, request(time => { scheduled.delete(id); if (paused) held.set(id, callback); else callback(time); }));
    return id;
  };
  target.cancelAnimationFrame = (id: number): void => {
    const real = scheduled.get(id);
    if (real !== undefined) { cancel(real); scheduled.delete(id); return; }
    if (!held.delete(id)) cancel(id);
  };
  return {
    get paused() { return paused; },
    setPaused(value: boolean) {
      if (value === paused) return;
      paused = value;
      if (paused) return;
      const resumed = [...held.values()]; held.clear();
      for (const callback of resumed) target.requestAnimationFrame(callback);
    },
    dispose() { target.requestAnimationFrame = request; target.cancelAnimationFrame = cancel; held.clear(); scheduled.clear(); },
  };
}
