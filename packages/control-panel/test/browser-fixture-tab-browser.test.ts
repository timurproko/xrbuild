import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// The page prerenders its own address the way the panel's reload does (ui/background-swap.js), reports through the server
// once the hidden copy has loaded, and is replaced by that copy when it navigates to the address. Each copy carries the
// number of the request that served it.
const page = (load: number) => `<!doctype html><html data-load="${load}"><title>Swap</title><script>
  window.prerenderSelf = () => {
    const rules = document.createElement('script');
    rules.type = 'speculationrules';
    rules.textContent = JSON.stringify({ prerender: [{ source: 'list', urls: [location.href], eagerness: 'immediate' }] });
    document.head.append(rules);
  };
  if (document.prerendering) addEventListener('load', () => fetch('/loaded?load=${load}'));
</script>`;

// The bug fixed with this test: in tab mode a command sent while a prerendered page replaced the shown one was refused
// ("Session with given id not found") or left unanswered until its time limit, which failed the browser-tab Update test.
test('tab mode answers every command sent while a prerendered page replaces the shown one', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  let loads = 0;
  const loaded = new Map<number, () => void>();
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://fixture');
    if (url.pathname === '/loaded') loaded.get(Number(url.searchParams.get('load')))?.();
    if (url.pathname !== '/') { response.writeHead(204).end(); return; }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page(++loads));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(url, '!!window.prerenderSelf');
    for (const round of [1, 2]) {
      const shown = Number(await evaluate('document.documentElement.dataset.load')), next = loads + 1;
      const hiddenLoaded = new Promise<void>(resolve => loaded.set(next, resolve));
      await evaluate('window.prerenderSelf()');
      await hiddenLoaded;
      // Commands sent back to back from several callers, so some reach Chrome while it switches pages.
      let switching = true;
      const answers: number[] = [], replaced = Promise.withResolvers<void>();
      const callers = Array.from({ length: 8 }, async () => {
        while (switching) {
          const load = Number(await evaluate('document.documentElement.dataset.load'));
          answers.push(load);
          if (load === next) replaced.resolve();
        }
      });
      try {
        // A task later, so this command has its answer before the switch could send it to the replacement as well.
        await evaluate('setTimeout(() => location.replace(location.href)); void 0');
        await Promise.race([replaced.promise, Promise.all(callers)]);
      } finally { switching = false; }
      await Promise.all(callers);
      const first = answers.indexOf(next);
      assert.deepEqual(answers.slice(0, first).filter(load => load !== shown), [], `round ${round}: the shown page answered until it was replaced`);
      assert.deepEqual(answers.slice(first).filter(load => load !== next), [], `round ${round}: then the page that replaced it answered`);
      assert.equal(await evaluate(`performance.getEntriesByType('navigation')[0].activationStart > 0`), true, `round ${round}: the prerendered page replaced the shown one`);
      t.diagnostic(`Round ${round}: ${first} answers from the shown page, then ${answers.length - first} from the page that replaced it.`);
    }
  }, { tab: true });
});
