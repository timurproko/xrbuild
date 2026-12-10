/** Opt-in React component layer. The vanilla SDK never imports this entry. */
export { mountApp, RuntimeContext, componentRenderer, type MountAppOptions, type AppMount } from './runtime.tsx';
export { useRuntime, useFrame, useHands, usePointer, useTarget } from './hooks.ts';
export type { ComponentPointerEvent, ComponentPointerHandlers, ComponentPointerType, ComponentPointerOptions } from '../index.ts';
