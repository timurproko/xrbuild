import { iconSvg } from './design-system.js';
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

/** An error summary above a bounded, copyable diagnostic block. Close is safe; Retry is always an explicit press. */
export function showErrorDialog({ title, message, details, retry }, { doc = document, container = doc.body } = {}) {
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
      </div>
    </div>`;
    const get = name => dialog.querySelector(`[data-error-${name}]`);
    view = { dialog, title: get('title'), message: get('message'), details: get('details'), block: get('block'), close: get('close'), retry: get('retry'), action: null };
    installJobLogCopy(get('copy'), () => view.details.textContent);
    view.close.addEventListener('click', () => dialog.close());
    view.retry.addEventListener('click', () => {
      const action = view.action;
      if (!dialog.open || !action) return;
      view.action = null;
      dialog.close();
      void Promise.resolve().then(action).catch(error => showErrorDialog({ title: view.title.textContent,
        message: 'The retry could not complete.', details: error.message || String(error), retry: action }, { doc, container }));
    });
    container.append(dialog);
    mounted.set(container, view);
  }
  view.title.textContent = title;
  view.message.textContent = message;
  view.details.textContent = details;
  view.block.hidden = !details;
  view.block.querySelector('.xrb-copy-pill')?.classList.remove('is-shown');
  view.action = retry;
  view.retry.hidden = !retry;
  if (!view.dialog.open) view.dialog.showModal();
  view.details.scrollTop = 0;
  view.close.focus();
  return view.dialog;
}
