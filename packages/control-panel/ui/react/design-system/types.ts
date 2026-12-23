// The design system's shared vocabulary: the size and tone unions every primitive draws from, so a variant is a typed
// word at the call site and one class in the stylesheet, never a free string.
import type { XrbIconName } from '../../design-system.js';

export type { XrbIconName };
export type Size = 'sm' | 'md';
/** The state tones a badge draws. `busy` is `warn` under the name the panel's models already send; `neutral` is the quiet fill. */
export type Tone = 'neutral' | 'none' | 'ok' | 'warn' | 'busy' | 'err' | 'rebuild' | 'live' | 'run';
export type Attrs = Record<string, string | number | boolean | undefined>;

export const join = (...names: Array<string | false | null | undefined>): string => names.filter(Boolean).join(' ');
