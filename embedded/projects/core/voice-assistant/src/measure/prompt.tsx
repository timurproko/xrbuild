import { useEffect, useState } from 'react';
import { useFrame } from '@app/runtime/react';
import { Label } from '@app/ui-components';
import type { FrameClock } from './stats.ts';

/** The sentence the measurement asks the wearer to say, shown above the workshop. */
export class PromptStore {
  private text: string | null = null;
  private listeners = new Set<() => void>();
  set(text: string | null) { this.text = text; for (const listener of this.listeners) listener(); }
  get() { return this.text; }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
}

/** Hands every frame's time to the measurement. */
export function FrameProbe({ clock }: { clock: FrameClock }) {
  useFrame(({ deltaSeconds }) => { clock.tick(deltaSeconds * 1000); });
  return null;
}

export function MeasurePrompt({ store }: { store: PromptStore }) {
  const [text, setText] = useState(store.get());
  useEffect(() => store.subscribe(() => setText(store.get())), [store]);
  return text ? <Label text={text} size={0.016} weight={700} position={[0, 0.2, 0.01]} /> : null;
}
