import { useRef, type PointerEvent as ReactPointer } from 'react';
import { Slider } from './number.tsx';

/** In and Out on the same track, in milliseconds; `onChange` gets the edge moved and its new place. */
export interface TimelineRange { in: number; out: number; onChange(edge: 'in' | 'out', ms: number): void }

export interface TimelineProps {
  /** The position, the length and the position's step, all in milliseconds. */
  at: number;
  length: number;
  step: number;
  onSeek(ms: number): void;
  /** With a range, In and Out are two handles on the track and the played part starts at In. */
  range?: TimelineRange;
  disabled?: boolean;
  /** How the position is spoken, such as `1:05`; plain seconds when left out. */
  time?(ms: number): string;
}

const EDGE_STEP_MS = 100;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} seconds`;

/**
 * One timeline: the Slider for the position and, when the recording has a range, In and Out as two handles on the same
 * track, each dragged with the pointer and moved with the keyboard through its own hidden range input.
 */
export function Timeline({ at, length, step, onSeek, range, disabled, time = seconds }: TimelineProps) {
  const root = useRef<HTMLDivElement>(null);
  const fraction = (ms: number) => length > 0 ? Math.min(1, Math.max(0, ms / length)) : 0;
  const drag = (edge: 'in' | 'out') => (event: ReactPointer<HTMLSpanElement>) => {
    if (!range || disabled || !root.current) return;
    event.preventDefault();
    const handle = event.currentTarget, box = root.current.getBoundingClientRect();
    handle.setPointerCapture(event.pointerId);
    // 8 px is half the Slider's thumb: the track's ends sit where the thumb's centre stops.
    const move = (next: PointerEvent) => range.onChange(edge, Math.round(Math.min(1, Math.max(0, (next.clientX - box.left - 8) / (box.width - 16))) * length / EDGE_STEP_MS) * EDGE_STEP_MS);
    const stop = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', stop); handle.removeEventListener('pointercancel', stop); };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', stop); handle.addEventListener('pointercancel', stop);
  };
  const handle = (edge: 'in' | 'out', label: string, value: number) => (
    <span className="ds-timeline-handle" data-edge={edge} data-tooltip={label} style={{ ['--edge' as string]: String(fraction(value)) }} onPointerDown={drag(edge)}>
      <input type="range" min={0} max={length} step={EDGE_STEP_MS} value={value} aria-label={label} aria-valuetext={seconds(value)} disabled={disabled} onChange={event => range!.onChange(edge, Number(event.target.value))} />
    </span>
  );
  return (
    <div className="ds-timeline" ref={root} data-range={range ? '' : undefined}
      style={{ ['--at' as string]: String(fraction(at)), ['--in' as string]: String(fraction(range ? range.in : 0)), ['--out' as string]: String(fraction(range ? range.out : length)) }}>
      <span className="ds-timeline-track" aria-hidden="true" /><span className="ds-timeline-kept" aria-hidden="true" /><span className="ds-timeline-played" aria-hidden="true" />
      <Slider fill={false} min={0} max={length} step={step} value={Math.min(length, at)} aria-label="Position" aria-valuetext={`${time(at)} of ${time(length)}`} disabled={disabled} onChange={event => onSeek(Number(event.target.value))} />
      {range ? handle('in', 'In', range.in) : null}
      {range ? handle('out', 'Out', range.out) : null}
    </div>
  );
}
