// The Add key / Replace key dialog. The typed key lives only in this component's state, which goes away when the dialog
// closes, and the request body is the only place it travels.
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button, Field, Help, IconButton, Input, tip } from '../../../design-system/components/index.ts';
import { Dialog } from '../../../design-system/composites/index.ts';
import type { KeyNameRule, KeyResult, ProviderCatalogEntry, ProviderState } from '../../../../src/agents-contract.ts';

export interface KeyDialogProps {
  provider: ProviderState;
  catalog: ProviderCatalogEntry | undefined;
  keyNameRule?: KeyNameRule;
  /** The name of the key being replaced; absent when a key is added. */
  replacing?: string;
  /** Every saved key's name: a new key needs a name none of them has. */
  takenNames: string[];
  /** Tests the key and saves it only when the provider accepts it. */
  submit(key: string, name?: string): Promise<KeyResult | undefined>;
  onClose(): void;
}

const underscored = (text: string) => text.replace(/\s+/gu, '_');

export function KeyDialog({ provider, catalog, keyNameRule, replacing, takenNames, submit, onClose }: KeyDialogProps) {
  const replace = replacing !== undefined;
  const dialog = useRef<HTMLDialogElement>(null), keyInput = useRef<HTMLInputElement>(null), nameInput = useRef<HTMLInputElement>(null);
  const caret = useRef<{ start: number; end: number; direction: 'forward' | 'backward' | 'none' } | null>(null);
  const nameCaret = useRef<{ start: number; end: number } | null>(null);
  const [key, setKey] = useState(''), [show, setShow] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState<Pick<KeyResult, 'field' | 'problem'> | null>(null);
  const [name, setName] = useState('');
  const busyRef = useRef(false);
  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  const prefix = catalog?.keyPrefix, mismatch = !!prefix && !!key.trim() && !key.trim().startsWith(prefix);
  const taken = !replace && !!name && takenNames.some(other => other.toLowerCase() === name.toLowerCase());
  const invalid = !replace && name && keyNameRule
    ? name.length > keyNameRule.maxLength ? keyNameRule.length : new RegExp(keyNameRule.pattern).test(name) ? null : keyNameRule.characters
    : null;
  const nameError = error?.field === 'name' ? error.problem : invalid || (taken ? 'Another saved key has this name.' : null);
  const keyError = error?.field === 'key' ? error.problem : null;
  const generalError = error && !error.field ? error.problem : null;
  const clearError = (field: 'name' | 'key') => setError(before => before?.field === field ? null : before);
  const updateName = (input: HTMLInputElement, value: string, start: number, end = start) => {
    clearError('name');
    if (value === name) { input.value = value; input.setSelectionRange(start, end); }
    else { nameCaret.current = { start, end }; setName(value); }
  };
  useLayoutEffect(() => {
    const selection = nameCaret.current;
    nameCaret.current = null;
    if (selection) nameInput.current?.setSelectionRange(selection.start, selection.end);
  }, [name]);
  useLayoutEffect(() => {
    if (busy) return;
    if (error?.field === 'name') nameInput.current?.focus();
    else if (error?.field === 'key') keyInput.current?.focus();
  }, [busy, error]);
  async function save() {
    const typed = key.trim();
    if (!typed || (!replace && (!name || nameError)) || busyRef.current) return;
    busyRef.current = true; setBusy(true); setShow(false); setError(null);
    try {
      const result = await submit(typed, replace ? undefined : name);
      if (result?.ok) { setKey(''); onClose(); return; }
      const field = replace && result?.field === 'name' ? undefined : result?.field;
      setError({ field, problem: result?.problem || 'The key could not be saved. Try again.' });
    } catch (e) { setError({ problem: (e as Error).message }); }
    finally { busyRef.current = false; setBusy(false); }
  }
  useLayoutEffect(() => {
    if (!caret.current) return;
    const { start, end, direction } = caret.current;
    caret.current = null;
    keyInput.current?.focus({ preventScroll: true });
    keyInput.current?.setSelectionRange(start, end, direction);
  }, [show]);
  const toggleVisibility = (event: MouseEvent<HTMLButtonElement>) => {
    const input = keyInput.current;
    if (event.detail > 0 && input) caret.current = { start: input.selectionStart ?? 0, end: input.selectionEnd ?? 0, direction: input.selectionDirection ?? 'none' };
    setShow(value => !value);
  };
  const visibilityLabel = show ? 'Hide key' : 'Show key';
  const close = () => { if (!busyRef.current) { setKey(''); onClose(); } };
  return createPortal(
    <dialog ref={dialog} className="ds-dialog ask" aria-labelledby="agents-key-title" data-agents-key-dialog={provider.id}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if ((event.target as HTMLElement).closest('[data-agents-close]')) close(); }}>
      <Dialog title={replace ? `Replace “${replacing}”` : `Add ${provider.label} key`} titleId="agents-key-title" close={{ attributes: { 'data-agents-close': '' } }}
        form={{ onSubmit: event => { event.preventDefault(); void save(); } }}>
        <p className="muted">{catalog?.keyUrl ? <><a href={catalog.keyUrl} target="_blank" rel="noopener noreferrer"
          aria-label={`Create a key at ${provider.label}`} {...tip(catalog.keyUrl)}>Create a key</a>, then paste it here.</> : 'Paste your key here.'}</p>
        {!replace ? <Field label="Key name" error={nameError}>
          <Input ref={nameInput} name="agents-key-name" value={name} disabled={busy} maxLength={keyNameRule?.maxLength} required autoFocus invalid={!!nameError}
            onChange={event => {
              const input = event.currentTarget, { value, selectionStart, selectionEnd } = input;
              updateName(input, underscored(value), underscored(value.slice(0, selectionStart ?? value.length)).length, underscored(value.slice(0, selectionEnd ?? value.length)).length);
            }} onPaste={event => {
              event.preventDefault();
              const input = event.currentTarget, start = input.selectionStart ?? name.length, end = input.selectionEnd ?? start;
              const pasted = underscored(event.clipboardData.getData('text').trim());
              updateName(input, name.slice(0, start) + pasted + name.slice(end), start + pasted.length);
            }} />
        </Field> : null}
        <Field as="div" label={<label htmlFor="agents-api-key">API key</label>}>
          <Input ref={keyInput} id="agents-api-key" type={show ? 'text' : 'password'} name="agents-key" autoComplete="off" spellCheck={false} autoFocus={replace} disabled={busy} value={key}
            placeholder={prefix ? `${prefix}…` : ''} invalid={!!keyError} onChange={event => { setKey(event.target.value); clearError('key'); }}
            trailingAction={<IconButton size="sm" icon="eye" label={visibilityLabel} tooltip={visibilityLabel} disabled={busy}
              onMouseDown={event => event.preventDefault()} onClick={toggleVisibility} />} />
          {mismatch && !error ? <span className="ds-help" role="status">This does not look like a {provider.label} key; they start with {prefix}.</span> : null}
          {keyError ? <Help error role="alert">{keyError}</Help> : null}
        </Field>
        {generalError ? <Help as="p" error role="alert">{generalError}</Help> : null}
        <div className="row ask-buttons"><span className="spacer" />
          <Button data-agents-close="" disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!key.trim() || (!replace && (!name || !!nameError))}>{busy ? 'Testing…' : 'Save'}</Button>
        </div>
      </Dialog>
    </dialog>, document.body);
}
