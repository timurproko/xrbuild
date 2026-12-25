import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { IconButton } from '../components/index.ts';

export interface NameEditorType { fontSize: string; fontFamily: string; lineHeight: string; letterSpacing: string; fontWeight: string }

export interface NameEditorProps {
  value: string;
  /** What is being named: it names the field and the Apply and Cancel buttons ("Apply project name"). */
  label: string;
  maxLength?: number;
  placeholder?: string;
  inputClassName?: string;
  /** The type of the text being renamed, so the field reads as that text rather than as a form field. */
  type: NameEditorType;
  /** The left edge of the text being renamed: with `alignText`, the field's text starts exactly there. */
  anchorLeft: number;
  alignText?: boolean;
  rowStyle?: CSSProperties;
  /** Extra attributes for the field and its Apply and Cancel buttons, for a script that finds them by its own names. */
  attributes?: { input?: Record<string, string>; apply?: Record<string, string>; cancel?: Record<string, string> };
  /** Called once: Apply, Enter and leaving the field save; Cancel and Escape do not. */
  onFinish: (save: boolean, value: string) => void;
}

/**
 * The behaviour of an inline name field: it aligns its text with the text it replaces, takes focus with its text
 * selected, finishes once, and keeps clicks and keys from reaching the row it sits in.
 */
export function useNameEditor({ anchorLeft, alignText, onFinish }: Pick<NameEditorProps, 'anchorLeft' | 'alignText' | 'onFinish'>) {
  const row = useRef<HTMLSpanElement>(null), input = useRef<HTMLInputElement>(null), finished = useRef(false);
  useLayoutEffect(() => {
    const field = input.current!, container = row.current!;
    if (alignText) {
      const style = getComputedStyle(field);
      const padding = anchorLeft - field.getBoundingClientRect().left - parseFloat(style.borderLeftWidth || '0');
      if (padding >= 0) field.style.paddingLeft = `${padding}px`;
      else {
        // A bare label has no inset around it: the field grows to the left, around the text's own anchor.
        const offset = padding - parseFloat(style.paddingLeft || '0');
        container.style.left = `${offset}px`;
        container.style.width = `calc(100% + ${-offset}px)`;
      }
    }
    field.focus();
    field.select();
  }, [anchorLeft, alignText]);
  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    onFinish(save, input.current!.value.trim());
  };
  return {
    row, input, finish,
    rowProps: {
      onClick: (event: { stopPropagation(): void }) => event.stopPropagation(),
      onMouseDown: (event: { stopPropagation(): void }) => event.stopPropagation(),
      onKeyUp: (event: { stopPropagation(): void }) => event.stopPropagation(),
      onKeyDown: (event: { key: string; stopPropagation(): void; preventDefault(): void }) => {
        event.stopPropagation();
        if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); finish(event.key === 'Enter'); }
      },
      // Leaving the field (but not for Apply or Cancel inside the row) keeps what was typed.
      onBlur: (event: { currentTarget: Element; relatedTarget: EventTarget | null }) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) finish(true); },
    },
    // Pressing Apply or Cancel must not move focus off the field first, or the blur above would save before Cancel runs.
    actionsProps: { onMouseDown: (event: { preventDefault(): void }) => event.preventDefault() },
  };
}

export function NameEditor({ value, label, maxLength = 100, placeholder, inputClassName, type, anchorLeft, alignText = true, rowStyle, attributes, onFinish }: NameEditorProps) {
  const editor = useNameEditor({ anchorLeft, alignText, onFinish });
  return <span ref={editor.row} className="xrb-name-editor" style={rowStyle} {...editor.rowProps}>
    <input ref={editor.input} type="text" className={inputClassName} defaultValue={value} maxLength={maxLength} placeholder={placeholder} data-name-input="" aria-label={label} style={type} {...attributes?.input} />
    <span className="xrb-name-editor-actions" {...editor.actionsProps}>
      <IconButton icon="check" data-no-tooltip="" data-name-apply="" {...attributes?.apply} label={`Apply ${label.toLowerCase()}`} onClick={() => editor.finish(true)} />
      <IconButton icon="close" data-no-tooltip="" data-name-cancel="" {...attributes?.cancel} label={`Cancel ${label.toLowerCase()}`} onClick={() => editor.finish(false)} />
    </span>
  </span>;
}
