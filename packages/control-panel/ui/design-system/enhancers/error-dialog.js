import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { jobLogCopyHandler } from './job-log.js';
// Node unit tests load this script without a DOM and cannot read .tsx; the browser always has a document.
const { ErrorDialog } = typeof document === 'undefined' ? {} : await import('../composites/error-dialog.tsx');

let nextId = 0;
const mounted = new WeakMap();
const styled = new WeakSet();

function loadStyles(doc) {
  if (styled.has(doc)) return;
  const sheet = doc.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('./error-dialog.css', import.meta.url).href;
  doc.head.append(sheet);
  styled.add(doc);
}

/** A queued, copyable notice. Closing is safe; each recovery action requires an explicit press. */
export function showErrorDialog(notice, { doc = document, container = doc.body } = {}) {
  let view = mounted.get(container);
  if (!view) {
    loadStyles(doc);
    const id = `xrb-error-${++nextId}`, dialog = doc.createElement('dialog');
    dialog.className = 'xrb-dialog xrb-error-dialog';
    dialog.dataset.xrbErrorDialog = '';
    dialog.setAttribute('aria-labelledby', `${id}-title`);
    dialog.setAttribute('aria-describedby', `${id}-message`);
    const root = createRoot(dialog);
    const get = name => dialog.querySelector(`[data-error-${name}]`);
    const pending = [];
    let current = null, recovering = null;
    const copyDetails = event => { const button = event.currentTarget; return jobLogCopyHandler(button, () => get('details').textContent)(event); };
    const draw = notice => flushSync(() => root.render(createElement(ErrorDialog, { idPrefix: id, ...notice,
      onClose: () => dialog.close(), onRetry: () => recover('retry'), onRestart: () => recover('restart'), onCopy: copyDetails })));
    const next = () => {
      // A newer notice must not replace the message, clipboard text or callbacks of an open recovery dialog.
      if (current || recovering || !pending.length) return;
      current = pending.shift();
      const { title, message, details, retry, restart } = current;
      draw({ title, message, details, retry: !!retry, restart: !!restart });
      get('block').querySelector('.xrb-copy-pill')?.classList.remove('is-shown');
      dialog.showModal();
      get('details').scrollTop = 0;
      get('close').focus();
    };
    dialog.addEventListener('close', () => { current = null; next(); });
    const recover = kind => {
      const shown = current, action = shown?.[kind];
      if (!dialog.open || !action) return;
      const progress = kind === 'retry' ? shown.retryProgress : null;
      let retryOwner;
      const release = () => {
        progress?.removeEventListener('close', onProgressClose);
        if (recovering !== release) return;
        recovering = null;
        next();
      };
      // Closing progress releases the queue, not the job. A close event from before Retry may arrive after it reopened.
      const onProgressClose = () => { if (!progress.open || shown.retryProgressOwner?.() !== retryOwner) release(); };
      recovering = release;
      progress?.addEventListener('close', onProgressClose);
      dialog.close();
      void Promise.resolve().then(() => {
        const work = action();
        retryOwner = shown.retryProgressOwner?.();
        return work;
      }).catch(error => view.enqueue({ ...shown,
        message: `Could not ${kind}. Review the details below.`, details: [shown.details, error?.message || String(error)].filter(Boolean).join('\n\n') }))
        .finally(release);
    };
    view = { dialog, enqueue(value) { pending.push(value); next(); } };
    container.append(dialog);
    mounted.set(container, view);
  }
  view.enqueue(notice);
  return view.dialog;
}
