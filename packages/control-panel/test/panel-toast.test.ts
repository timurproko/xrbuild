import assert from 'node:assert/strict';
import test from 'node:test';
import { notifyPanel, setPanelNotifier, type PanelToast } from '../src/plugin-service.ts';

test('core and plugins raise toasts through one validated path', () => {
  const sent: PanelToast[] = [];
  setPanelNotifier(toast => sent.push(toast));
  try {
    notifyPanel({ title: 'SOMA hand mesh', message: 'GPU runtime installed', tone: 'ok', id: 'soma', actions: [{ label: 'Open Hands', href: '/hands/' }, { label: 'Elsewhere', href: 'https://example.invalid' }] });
    notifyPanel({ title: '' });
    notifyPanel({ title: 'x'.repeat(500), tone: 'loud' as never });
    assert.deepEqual(sent[0], { title: 'SOMA hand mesh', message: 'GPU runtime installed', tone: 'ok', id: 'soma', action: { label: 'Open Hands', href: '/hands/' } }, 'only a panel link may be the primary action');
    assert.equal(sent.length, 2, 'a toast without a title is dropped');
    assert.equal(sent[1].title.length, 120); assert.equal(sent[1].tone, 'info', 'unknown tones fall back to info');
  } finally { setPanelNotifier(null); }
});

test('toasts stay in front of the overlay scrollbars and other top-layer elements', async () => {
  const { readFile } = await import('node:fs/promises');
  const toastSource = await readFile(new URL('../ui/design-system/enhancers/toast.js', import.meta.url), 'utf8');
  const scrollbarSource = await readFile(new URL('../ui/design-system/enhancers/scrollbars.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../ui/design-system/design-system.css', import.meta.url), 'utf8');
  assert.match(css, /\.ds-toasts \{ position: fixed; inset: auto var\(--ds-space-16\) calc\(var\(--ds-bottom-reserve, 0px\) \+ 12px\) auto;/, 'toasts sit above the status bar');
  assert.match(scrollbarSource, /showPopover\(\);[^\n]*\n[^\n]*\n\s*doc\.dispatchEvent\(new win\.Event\('ds-layer-open'\)\)/, 'a new scrollbar layer announces itself');
  assert.match(toastSource, /doc\.addEventListener\('ds-layer-open', show\)/, 'the toasts move back to the front');
  assert.match(toastSource, /if \(!layer\.childElementCount\) layer\.xrbRaise\?\.\(\);/, 'a first toast is raised above every open layer');
});

test('a long toast message scrolls inside a toast of normal height; title, Retry and close stay visible and work', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const { componentSettingsFixture } = await import('./component-settings.fixture.ts');
  const { withBrowser, sleep } = await import('./browser-fixture.ts');
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    // The person's 125% zoom.
    await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 1.25, mobile: false });
    await navigate(f.server.url, `!!document.querySelector('#component-settings')`);
    // The kind of message the person saw: a rename of a long Windows path.
    const dir = ['C:', 'Users', 'someone', '.xrbuild-dev', 'workspace', 'projects', 'core', 'sample-app'].join('\\');
    const path = `${dir}\\.xrb-manifest-0f9c2b51-6a1e-4f7e-9d3c-2b8a7e5d4c10.tmp`;
    const message = `EPERM: operation not permitted, rename '${path}' -> '${dir}\\app.json'`;
    const measure = (id: string) => `(() => { const card = document.querySelector('[data-toast-id="${id}"]'); if (!card) return null; const text = card.querySelector('.ds-toast-text'), title = card.querySelector('strong'), retry = card.querySelector('button.ds-toast-action'), close = card.querySelector('.ds-toast-close');
      const inView = el => { const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && !!hit && (hit === el || el.contains(hit)); };
      return { height: card.getBoundingClientRect().height, scroll: text?.scrollHeight ?? 0, client: text?.clientHeight ?? 0, overflow: text ? getComputedStyle(text).overflowY : '', wide: text ? text.scrollWidth > text.clientWidth + 1 : false,
        title: inView(title), retry: retry ? inView(retry) : null, close: inView(close) }; })()`;
    await evaluate(`(async () => { const { toast } = await import('/design-system/enhancers/toast.js'); window.__retried = [];
      toast({ id: 'short', title: 'Not saved', message: 'EPERM: operation not permitted', tone: 'err', action: { label: 'Retry', onClick: () => window.__retried.push('short') } });
      toast({ id: 'long', title: 'Not saved', message: ${JSON.stringify(message)}, tone: 'err', action: { label: 'Retry', onClick: () => window.__retried.push('long') } });
      for (const tone of ['info', 'ok', 'warn', 'rebuild']) toast({ id: tone, title: tone, message: ${JSON.stringify(path)}.repeat(3), tone, timeoutMs: 0 });
      return true; })()`);
    await sleep(300);
    const short = await evaluate(measure('short')) as any, long = await evaluate(measure('long')) as any;
    // Normal height: the title, three lines of message and the action row; the long message adds nothing beyond that.
    const cap = await evaluate(`(() => { const t = document.querySelector('[data-toast-id="long"] .ds-toast-text'); return parseFloat(getComputedStyle(t).lineHeight) * 3; })()`) as number;
    assert.ok(Math.abs(long.client - cap) <= 1, `the message area is capped at three lines (${long.client} vs ${cap})`);
    assert.ok(long.scroll > long.client + 10 && long.overflow === 'auto', `the long text scrolls inside the toast (${long.scroll} > ${long.client})`);
    assert.equal(long.wide, false, 'long paths wrap; nothing scrolls sideways');
    assert.ok(long.height - short.height <= cap - short.client + 1, `the toast does not grow with its text (${long.height} vs ${short.height})`);
    assert.ok(long.height < 200, `a normal toast height (${long.height}px)`);
    for (const key of ['title', 'retry', 'close'] as const) assert.equal(long[key], true, `${key} stays visible and on top`);
    for (const tone of ['info', 'ok', 'warn', 'rebuild']) {
      const other = await evaluate(measure(tone)) as any;
      assert.ok(Math.abs(other.client - cap) <= 1 && other.scroll > other.client, `${tone}: the same cap and scrolling`);
    }
    // The text really scrolls, and Retry and close still work.
    const scrolled = await evaluate(`(() => { const t = document.querySelector('[data-toast-id="long"] .ds-toast-text'); t.scrollTop = t.scrollHeight; return t.scrollTop; })()`) as number;
    assert.ok(scrolled > 0, 'scrolled to the end of the message');
    const click = async (selector: string) => { const r = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as any;
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 }); };
    await click('[data-toast-id="long"] button.ds-toast-action');
    assert.deepEqual(await evaluate('window.__retried'), ['long'], 'Retry is clickable');
    // The toasts stack from the bottom, so the long one leaving moves the short one down when its 180 ms fade ends; the close
    // button is only aimed at once the stack has settled, or a slow runner clicks where the button used to be.
    for (let i = 0; i < 40 && await evaluate(`!!document.querySelector('[data-toast-id="long"]')`); i++) await sleep(50);
    assert.equal(await evaluate(`!!document.querySelector('[data-toast-id="long"]')`), false, 'Retry closed its toast');
    await click('[data-toast-id="short"] .ds-toast-close');
    for (let i = 0; i < 20 && await evaluate(`!!document.querySelector('[data-toast-id="short"]')`); i++) await sleep(50);
    assert.equal(await evaluate(`!!document.querySelector('[data-toast-id="short"]')`), false, 'close is clickable');
  });
});
