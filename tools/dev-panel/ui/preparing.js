// Shows the development command's preparation and moves into the panel once it answers on this address.
const title = document.getElementById('preparing-title'), step = document.getElementById('preparing-step');
const spinner = document.getElementById('preparing-spinner');
const POLL_MS = 500;
async function poll() {
  try {
    const response = await fetch('/api/preparing', { cache: 'no-store' });
    const data = response.ok ? await response.json().catch(() => null) : null;
    // Anything but the preparing answer is the panel itself: load it at the path this tab was opened with.
    if (!data?.preparing) { location.reload(); return; }
    // A title and one line: the reason and what to do on failure; the file count while copying, else the step.
    if (data.failed) {
      const reason = String(data.failed).trim();
      title.textContent = 'Preparation failed'; spinner.hidden = true;
      step.textContent = `${reason}${/[.!?]$/.test(reason) ? '' : '.'} Fix it and run the command again.`;
      document.title = 'XR Build · Preparation failed';
      return;
    }
    step.textContent = data.files ? `${data.files.toLocaleString('en-US')} ${data.files === 1 ? 'file' : 'files'} copied.` : data.step;
  } catch { /* the address is between the preparing page and the panel: keep waiting */ }
  setTimeout(poll, POLL_MS);
}
void poll();
