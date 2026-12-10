/** @deprecated Use @app/runtime/react. */
import { useRuntime, useFrame } from '@app/runtime/react';
import type { XrbAppRuntime, XrbAppFrame } from '@xr-build/sdk';
export { useHands as useXrbHands, usePointer as useXrbPointer, useTarget as useXrbTarget } from '@app/runtime/react';
export function useXrb(): XrbAppRuntime { return useRuntime() as XrbAppRuntime; }
export function useXrbFrame(callback: (frame: XrbAppFrame) => void): void {
  useFrame(frame => callback({ ...frame, xrb: frame.runtime }));
}
