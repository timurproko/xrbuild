// Shows the development command's preparation and moves into the panel once it answers on this address.
import { preparationMessage, renderPreparationTitle } from '/preparation-progress.js';
const title = document.getElementById('preparing-title'), step = document.getElementById('preparing-step');
const spinner = document.getElementById('preparing-spinner');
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
      return;
    }
    document.title = `XR Build · ${renderPreparationTitle(title, data)}`;
    step.textContent = preparationMessage(data);
  } catch { /* the address is between the preparing page and the panel: keep waiting */ }
  setTimeout(poll, POLL_MS);
}
void poll();
