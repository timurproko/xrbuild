// A preview on a chosen screen waits here, empty, until the panel has proven that this window is on that screen. Only then
// does the panel give out the app's address. A preview that was refused or stopped is closed by the panel; nothing loads.
const scope = new URLSearchParams(location.search);
const query = new URLSearchParams({ token: scope.get('token') ?? '', session: scope.get('session') ?? '' });
for (;;) {
  let reply = null;
  try { reply = await fetch(`/api/preview/hold?${query}`, { cache: 'no-store' }); } catch { /* the panel may be busy; ask again */ }
  if (reply && !reply.ok) break;
  const { href } = reply ? await reply.json() : {};
  if (href) { location.replace(href); break; }
  await new Promise((resolve) => setTimeout(resolve, 150));
}
