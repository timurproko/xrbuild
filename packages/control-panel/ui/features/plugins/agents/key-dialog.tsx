// The Add key / Replace key dialog. The typed key lives only in this component's state, which goes away when the dialog
// closes, and the request body is the only place it travels.
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button, Field, Help, IconButton, Input, tip } from '../../../design-system/components/index.ts';
import { Dialog } from '../../../design-system/composites/index.ts';
import type { KeyResult, ProviderCatalogEntry, ProviderState } from '../../../../src/agents-contract.ts';

export interface KeyDialogProps {
  provider: ProviderState;
  catalog: ProviderCatalogEntry | undefined;
  /** The name of the key being replaced; absent when a key is added. */
  replacing?: string;
  /** Every saved key's name: a new key needs a name none of them has. */
  takenNames: string[];
  /** Tests the key and saves it only when the provider accepts it. */
  submit(key: string, name?: string): Promise<KeyResult | undefined>;
  onClose(): void;
}

export function KeyDialog({ provider, catalog, replacing, takenNames, submit, onClose }: KeyDialogProps) {
  const replace = replacing !== undefined;
  const dialog = useRef<HTMLDialogElement>(null), keyInput = useRef<HTMLInputElement>(null);
  const caret = useRef<{ start: number; end: number; direction: 'forward' | 'backward' | 'none' } | null>(null);
  const [key, setKey] = useState(''), [show, setShow] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [name, setName] = useState('');
  const busyRef = useRef(false);
  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  const prefix = catalog?.keyPrefix, mismatch = !!prefix && !!key.trim() && !key.trim().startsWith(prefix);
  const typedName = name.trim().toLowerCase();
  const taken = !replace && typedName ? takenNames.find(other => other.toLowerCase() === typedName) : undefined;
  async function save() {
    const typed = key.trim();
    if (!typed || (!replace && (!name.trim() || taken !== undefined)) || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    const pending = submit(typed, replace ? undefined : name.trim());
    setKey('');
    try {
      const result = await pending;
      if (result?.ok) { onClose(); return; }
      setError(result?.problem || `${provider.label} rejected this key.`);
    } catch (e) { setError((e as Error).message); }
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
  const close = () => { if (!busyRef.current) onClose(); };
  return createPortal(
    <dialog ref={dialog} className="ds-dialog ask" aria-labelledby="agents-key-title" data-agents-key-dialog={provider.id}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if ((event.target as HTMLElement).closest('[data-agents-close]')) close(); }}>
      <Dialog title={replace ? `Replace “${replacing}”` : `Add ${provider.label} key`} titleId="agents-key-title" close={{ attributes: { 'data-agents-close': '' } }}
        form={{ onSubmit: event => { event.preventDefault(); void save(); } }}>
        <p className="muted">{catalog?.keyUrl ? <><a href={catalog.keyUrl} target="_blank" rel="noopener noreferrer"
          aria-label={`Create a key at ${provider.label}`} {...tip(catalog.keyUrl)}>Create a key</a>, then paste it here.</> : 'Paste your key here.'}</p>
        {!replace ? <Field label="Key name" error={taken !== undefined ? `Another saved key is named “${taken}”.` : null}>
          <Input name="agents-key-name" value={name} onChange={event => setName(event.target.value)} disabled={busy} maxLength={100} required autoFocus aria-invalid={taken !== undefined || undefined} />
        </Field> : null}
        <Field as="div" label={<label htmlFor="agents-api-key">API key</label>}>
          <Input ref={keyInput} id="agents-api-key" type={show ? 'text' : 'password'} name="agents-key" autoComplete="off" spellCheck={false} autoFocus={replace} disabled={busy} value={key}
            placeholder={prefix ? `${prefix}…` : ''} aria-invalid={error || mismatch ? true : undefined} onChange={event => setKey(event.target.value)}
            trailingAction={<IconButton size="sm" icon="eye" label={visibilityLabel} tooltip={visibilityLabel} disabled={busy}
              onMouseDown={event => event.preventDefault()} onClick={toggleVisibility} />} />
          {mismatch ? <span className="ds-help" role="status">This does not look like a {provider.label} key; they start with {prefix}.</span> : null}
          {error ? <Help error>{error}</Help> : null}
        </Field>
        <div className="row ask-buttons"><span className="spacer" />
          <Button data-agents-close="" disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!key.trim() || (!replace && (!name.trim() || taken !== undefined))}>{busy ? 'Testing…' : 'Save'}</Button>
        </div>
      </Dialog>
    </dialog>, document.body);
}
