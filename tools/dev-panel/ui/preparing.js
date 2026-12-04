// Shows the development command's preparation and moves into the panel once it answers on this address.
const title = document.getElementById('preparing-title'), step = document.getElementById('preparing-step');
const files = document.getElementById('preparing-files'), spinner = document.getElementById('preparing-spinner');
const POLL_MS = 500;
async function poll() {
  try {
    const response = await fetch('/api/preparing', { cache: 'no-store' });
    const data = response.ok ? await response.json().catch(() => null) : null;
    // Anything but the preparing answer is the panel itself: load it at the path this tab was opened with.
    if (!data?.preparing) { location.reload(); return; }
    if (data.failed) {
      title.textContent = 'Preparation failed'; step.textContent = data.failed; spinner.hidden = true;
      files.textContent = 'Fix it and run the command again.'; files.hidden = false;
      document.title = 'XR Build · Preparation failed';
      return;
    }
    step.textContent = data.step;
    files.hidden = !data.files; files.textContent = `${data.files.toLocaleString('en-US')} ${data.files === 1 ? 'file' : 'files'} copied`;
  } catch { /* the address is between the preparing page and the panel: keep waiting */ }
  setTimeout(poll, POLL_MS);
}
void poll();
