// Shows the development command's preparation and moves into the panel once it answers on this address.
import { preparationCard } from '/design-system/enhancers/preparation-progress.js';
const card = preparationCard(document);
document.body.append(card.element);
const POLL_MS = 500;
async function poll() {
  try {
    const response = await fetch('/api/preparing', { cache: 'no-store' });
    const data = response.ok ? await response.json().catch(() => null) : null;
    // Anything but the preparing answer is the panel itself: load it at the path this tab was opened with.
    if (!data?.preparing) { location.reload(); return; }
    // A title with the shared (X/Y) suffix and one named step; a real failure replaces progress and stops polling.
    document.title = `XR Build · ${card.render(data)}`;
    if (data.failed) return;
  } catch { /* the address is between the preparing page and the panel: keep waiting */ }
  setTimeout(poll, POLL_MS);
}
void poll();
