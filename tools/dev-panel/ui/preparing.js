// Shows the development command's preparation and moves into the panel once it answers on this address.
import { preparationMessage, renderPreparationTitle } from '/preparation-progress.js';
import { iconSvg } from '/design-system.js';
import { followLog, installJobLogCopy } from '/job-log.js';
const title = document.getElementById('preparing-title'), step = document.getElementById('preparing-step');
const spinner = document.getElementById('preparing-spinner'), card = document.getElementById('preparing');
const output = document.getElementById('preparing-output'), log = document.getElementById('preparing-log');
const copy = document.getElementById('preparing-copy');
copy.innerHTML = iconSvg('copy');
let failure = '';
// The copied text is what someone needs to act on it: the reason, then the output that led to it.
installJobLogCopy(copy, () => failure);
const POLL_MS = 500;
async function poll() {
  try {
    const response = await fetch('/api/preparing', { cache: 'no-store' });
    const data = response.ok ? await response.json().catch(() => null) : null;
    // Anything but the preparing answer is the panel itself: load it at the path this tab was opened with.
    if (!data?.preparing) { location.reload(); return; }
    // A title with the shared (X/Y) suffix and one named step; real failures replace progress.
    if (data.failed) {
      const reason = String(data.failed).trim();
      title.textContent = 'Preparation failed'; spinner.hidden = true;
      step.textContent = `${reason}${/[.!?]$/.test(reason) ? '' : '.'} Fix it and run the command again.`;
      document.title = 'XR Build · Preparation failed';
      const text = String(data.log ?? '').trimEnd();
      failure = text ? `${reason}\n\n${text}` : reason;
      card.classList.add('is-failed'); card.setAttribute('role', 'alert');
      output.hidden = !text; followLog(log).show(text);
      return;
    }
    document.title = `XR Build · ${renderPreparationTitle(title, data)}`;
    step.textContent = preparationMessage(data);
  } catch { /* the address is between the preparing page and the panel: keep waiting */ }
  setTimeout(poll, POLL_MS);
}
void poll();
