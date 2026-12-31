import type { VoiceContext, VoiceControl } from './types.ts';
import type { VoiceRegistry } from './registry.ts';

/**
 * The compact context sent with each sentence: the scene, the controls the person can see and their values, what the pointer
 * is on, which control has focus, and where dictated words would go. Hidden controls are left out, which keeps the prompt
 * short and keeps the model from naming what is not on screen.
 */
export function buildContext(registry: VoiceRegistry): VoiceContext {
  const controls: VoiceContext['controls'] = [];
  let hover: string | undefined, dictation: string | undefined;
  for (const control of registry.allControls()) {
    const state = control.read();
    if (!state.visible) continue;
    const entry: VoiceContext['controls'][number] = { id: control.id, kind: control.kind, label: control.label, enabled: state.enabled };
    if (state.value !== undefined) entry.value = state.value;
    if (control.options) entry.options = control.options.map(option => option.label);
    if (control.range) entry.range = control.range;
    if (control.required) entry.required = true;
    controls.push(entry);
    if (state.hover) hover = control.id;
    if (control.kind === 'text' && (state.focus || registry.focus === control.id)) dictation = control.id;
  }
  const focus = registry.focus && controls.some(control => control.id === registry.focus) ? registry.focus : undefined;
  const recent = registry.recent && controls.some(control => control.id === registry.recent) ? registry.recent : undefined;
  return { scene: registry.scene, controls, ...(hover ? { hover } : {}), ...(focus ? { focus } : {}), ...(dictation ? { dictation } : {}), ...(recent ? { recent } : {}),
    actions: registry.allActions().map(action => ({ id: action.id, description: action.description })) };
}

const KIND_WORD: Record<VoiceControl['kind'], string> = { button: 'button', toggle: 'switch', choice: 'choice', slider: 'slider', text: 'text', dialog: 'dialog' };

const valueText = (value: unknown) => typeof value === 'boolean' ? (value ? 'on' : 'off') : String(value);

/** The context as the model reads it: one line per control, short enough for a 270M model to keep its place. */
export function contextText(context: VoiceContext): string {
  const lines = [`screen: ${context.scene}`];
  for (const control of context.controls) {
    let line = `${control.id} (${KIND_WORD[control.kind]}) "${control.label}"`;
    if (control.value !== undefined) line += ` = ${valueText(control.value)}`;
    if (control.options) line += `; options: ${control.options.join(', ')}`;
    if (control.range) line += `; ${control.range.min} to ${control.range.max}${control.range.unit ? ` ${control.range.unit}` : ''}`;
    if (!control.enabled) line += '; disabled';
    lines.push(line);
  }
  for (const action of context.actions) lines.push(`action ${action.id}: ${action.description}`);
  if (context.hover) lines.push(`pointer on: ${context.hover}`);
  if (context.focus) lines.push(`focus: ${context.focus}`);
  if (context.recent) lines.push(`last changed: ${context.recent}`);
  if (context.dictation) lines.push(`dictating into: ${context.dictation}`);
  return lines.join('\n');
}
