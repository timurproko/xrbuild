/** @deprecated Use @app/runtime/react. */
import { useRuntime, useFrame } from '../../runtime/src/react/hooks.ts';
import type { XrbAppRuntime, XrbAppFrame } from '../../sdk/src/index.ts';
export { useHands as useXrbHands, usePointer as useXrbPointer, useTarget as useXrbTarget } from '../../runtime/src/react/hooks.ts';
export function useXrb(): XrbAppRuntime { return useRuntime() as XrbAppRuntime; }
export function useXrbFrame(callback: (frame: XrbAppFrame) => void): void {
  useFrame(frame => callback({ ...frame, xrb: frame.runtime }));
}
