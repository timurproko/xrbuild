import { iconSvg } from '../design-system.js';
import { installJobLogCopy } from './job-log.js';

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
    dialog.innerHTML = `<div class="xrb-stack">
      <header class="xrb-dialog-header"><h3 id="${id}-title" data-error-title></h3></header>
      <p class="muted" id="${id}-message" data-error-message></p>
      <div class="xrb-copy-block xrb-copy-block-area" data-error-block>
        <button type="button" class="xrb-icon-button xrb-copy-action" aria-label="Copy error details" data-error-copy>${iconSvg('copy')}</button>
        <pre class="log" aria-label="Error details" tabindex="0" data-error-details></pre>
      </div>
      <div class="xrb-dialog-actions">
        <button type="button" data-error-close>Close</button>
        <button type="button" class="primary" data-error-retry>Retry</button>
        <button type="button" class="primary" data-error-restart>Restart</button>
      </div>
    </div>`;
    const get = name => dialog.querySelector(`[data-error-${name}]`);
    const pending = [];
    let current = null, recovering = null;
    const next = () => {
      // A newer notice must not replace the message, clipboard text or callbacks of an open recovery dialog.
      if (current || recovering || !pending.length) return;
      current = pending.shift();
      const { title, message, details, retry, restart } = current;
      view.title.textContent = title;
      view.message.textContent = message;
      view.details.textContent = details;
      view.block.hidden = !details;
      view.block.querySelector('.xrb-copy-pill')?.classList.remove('is-shown');
      view.retry.hidden = !retry;
      view.retry.classList.toggle('primary', !restart);
      view.restart.hidden = !restart;
      dialog.showModal();
      view.details.scrollTop = 0;
      view.close.focus();
    };
    view = { dialog, title: get('title'), message: get('message'), details: get('details'), block: get('block'),
      close: get('close'), retry: get('retry'), restart: get('restart'), enqueue(value) { pending.push(value); next(); } };
    installJobLogCopy(get('copy'), () => view.details.textContent);
    view.close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => { current = null; next(); });
    for (const kind of ['retry', 'restart']) view[kind].addEventListener('click', () => {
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
    });
    container.append(dialog);
    mounted.set(container, view);
  }
  view.enqueue(notice);
  return view.dialog;
}
