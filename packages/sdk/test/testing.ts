export { readHandsRecording } from './recording.ts';
export * from './fixtures.ts';
export * from './stability.ts';
export * from './mesh-motion-bench.ts';
export * from './mesh-motion-metrics.ts';
export const recordingDataRoot = new URL('./data/', import.meta.url);
