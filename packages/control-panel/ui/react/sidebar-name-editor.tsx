import { useLayoutEffect, useRef } from 'react';

export type SidebarNameEdit = {
  value: string;
  anchorLeft: number;
  height: number;
  fontSize: string;
  fontFamily: string;
  lineHeight: string;
  letterSpacing: string;
  onFinish: (save: boolean, value: string) => void;
};

export function SidebarNameEditor({ edit }: { edit: SidebarNameEdit }) {
  const row = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  useLayoutEffect(() => {
    const field = input.current!, container = row.current!;
    const style = getComputedStyle(field);
    const padding = edit.anchorLeft - field.getBoundingClientRect().left - parseFloat(style.borderLeftWidth || '0');
    if (padding >= 0) field.style.paddingLeft = `${padding}px`;
    else {
      const offset = padding - parseFloat(style.paddingLeft || '0');
      container.style.left = `${offset}px`;
      container.style.width = `calc(100% + ${-offset}px)`;
    }
    field.focus();
    field.select();
  }, [edit]);
  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    edit.onFinish(save, input.current!.value.trim());
  };
  return <span ref={row} className="xrb-name-editor" style={{ marginBlock: `${(edit.height - 28) / 2}px` }} onClick={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()} onKeyUp={event => event.stopPropagation()} onKeyDown={event => {
    event.stopPropagation();
    if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); finish(event.key === 'Enter'); }
  }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) finish(true); }}>
    <input ref={input} type="text" className="rename" defaultValue={edit.value} maxLength={100} data-name-input="" aria-label="Project name" style={{ fontSize: edit.fontSize, fontFamily: edit.fontFamily, lineHeight: edit.lineHeight, letterSpacing: edit.letterSpacing, fontWeight: '400' }} />
    <span className="xrb-name-editor-actions" onMouseDown={event => event.preventDefault()}>
      <button type="button" className="xrb-icon-button" data-no-tooltip="" data-name-apply="" aria-label="Apply project name" onClick={() => finish(true)}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
      <button type="button" className="xrb-icon-button" data-no-tooltip="" data-name-cancel="" aria-label="Cancel project name" onClick={() => finish(false)}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></button>
    </span>
  </span>;
}
