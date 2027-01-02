import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsEndpoint, connectComponentSettings } from '../src/component-settings-client.ts';
import { componentMetadataErrors, componentOptionsOffered, componentSeveralValues, componentToggleOn, componentValuesOffered, resolveComponentGroups, type ComponentMetadata } from '../src/component-settings.ts';
const metadata: ComponentMetadata = { componentLibraries: { 'bundled:ui-kit': { props: { theme: 'theme' }, defaults: { theme: 'default' } } } };
const href = 'https://app.local/index.html?app-panel=http://127.0.0.1:5486/&app-project=launcher&app-hand-profile-run=run-1';
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('only existing bounded managed launch identities produce a settings endpoint', () => {
  assert.equal(componentSettingsEndpoint('http://localhost:5173/'), null);
  assert.equal(componentSettingsEndpoint(href.replace('http://127.0.0.1:5486/', 'https://outside.test/')), null);
  assert.equal(componentSettingsEndpoint(href.replace('https://app.local', 'https://outside.test')), null);
  assert.equal(componentSettingsEndpoint(href.replace('&app-hand-profile-run=run-1', '')), null);
  assert.equal(componentSettingsEndpoint(href)?.searchParams.get('run'), 'run-1');
  const preview = componentSettingsEndpoint('http://127.0.0.1:5173/?app-panel=http://127.0.0.1:5486/&app-project=launcher&app-preview-token=token&app-preview-session=session&app-preview-route=/preview/launcher/');
  assert.equal(preview?.searchParams.get('session'), 'session');
  assert.equal(preview?.searchParams.get('route'), '/preview/launcher/');
});

test('saved standalone startup uses compiled project settings and never starts polling', async () => {
  let requests = 0;
  const connection = await connectComponentSettings({ ...metadata, componentSettings: { 'bundled:ui-kit': { theme: 'accent' } } }, { href: 'https://example.test/apps/launcher/', fetch: async () => { requests++; throw new Error(); } });
  assert.deepEqual(connection.props, { theme: 'accent' });
  connection.subscribe(() => assert.fail('standalone subscription'));
  connection.dispose(); assert.equal(requests, 0);
});

test('initial snapshot and live values retain last good props through disconnect and stop on retirement', async t => {
  let value: unknown = { 'bundled:ui-kit': { theme: 'accent' } }, status = 200, requests = 0;
  const connection = await connectComponentSettings(metadata, { href, intervalMs: 5, fetch: async () => { requests++; return Response.json(value, { status }); } });
  t.after(() => connection.dispose());
  assert.deepEqual(connection.props, { theme: 'accent' });
  const events: Record<string, string>[] = [];
  connection.subscribe(props => events.push(props));
  value = { 'bundled:ui-kit': { theme: 'default' } };
  for (let i = 0; i < 50 && !events.length; i++) await sleep(5);
  assert.deepEqual(events, [{ theme: 'default' }]);
  status = 503; value = {};
  await sleep(20); assert.deepEqual(connection.props, { theme: 'default' });
  status = 200; value = { 'bundled:ui-kit': { theme: 42 } };
  await sleep(20); assert.equal(events.length, 1);
  status = 404;
  await sleep(20); const retiredRequests = requests;
  value = { 'bundled:ui-kit': { theme: 'accent' } }; status = 200;
  await sleep(20); assert.equal(requests, retiredRequests); assert.equal(events.length, 1);
});

test('a page lifetime can retire pending initial settings before any mount or subscription', async () => {
  const lifetime = new AbortController(); let signal: AbortSignal | undefined;
  const pending = connectComponentSettings(metadata, { href, signal: lifetime.signal, fetch: async (_url, options) => {
    signal = options?.signal as AbortSignal;
    return new Promise<Response>((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('retired')), { once: true }));
  } });
  lifetime.abort(); const connection = await pending;
  assert.equal(signal?.aborted, true);
  connection.subscribe(() => assert.fail('retired initial settings')); connection.dispose();
  assert.deepEqual(connection.props, { theme: 'default' });
});

test('disposal aborts pending reads and forbids callbacks from the retired connection', async () => {
  let respond: ((response: Response) => void) | undefined, signal: AbortSignal | undefined, calls = 0;
  const connection = await connectComponentSettings(metadata, { href, intervalMs: 5, fetch: async (_url, options) => {
    if (!calls++) return Response.json({});
    signal = options?.signal as AbortSignal;
    return new Promise<Response>(resolve => { respond = resolve; });
  } });
  connection.subscribe(() => assert.fail('retired callback'));
  for (let i = 0; i < 50 && !respond; i++) await sleep(5);
  assert.ok(respond);
  connection.dispose(); assert.equal(signal?.aborted, true);
  respond!(Response.json({ 'bundled:ui-kit': { theme: 'accent' } }));
  await sleep(20); assert.deepEqual(connection.props, { theme: 'default' });
});

const kinds: ComponentMetadata = { componentLibrary: { parameters: {
  understanding: { type: 'heading', label: 'Understanding' },
  several: { type: 'toggle', label: 'Several actions', default: 'on' },
  load: { type: 'several', label: 'Load', default: 'a|b', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }] },
  model: { type: 'choice', label: 'Model', default: 'gpu', lock: 'next-start', options: [{ value: 'gpu', label: 'GPU' }, { value: 'cpu', label: 'CPU' }] },
} } };

test('toggle, several-of, heading and next-start lock declarations are accepted', () => {
  assert.deepEqual(componentMetadataErrors(kinds), []);
});

test('declarations that cannot be saved as strings are refused', () => {
  const bad = (name: string, parameter: object) => componentMetadataErrors({ componentLibrary: { parameters: { [name]: parameter as never } } }).map(e => e.field);
  assert.deepEqual(bad('t', { type: 'toggle', label: 'T', default: 'yes' }), ['componentLibrary.parameters.t']);
  assert.deepEqual(bad('h', { type: 'heading', label: 'H', default: 'x' }), ['componentLibrary.parameters.h']);
  assert.deepEqual(bad('s', { type: 'several', label: 'S', default: 'z', options: [{ value: 'a', label: 'A' }] }), ['componentLibrary.parameters.s']);
  assert.deepEqual(bad('s', { type: 'several', label: 'S', default: 'a', options: [{ value: 'a|b', label: 'A' }] }), ['componentLibrary.parameters.s']);
  assert.deepEqual(bad('c', { type: 'choice', label: 'C', default: 'a', lock: 'always', options: [{ value: 'a', label: 'A' }] }), ['componentLibrary.parameters.c']);
});

// A heading marked `subtab` is a small tab of the library in the App card: always shown, only on a heading, at most 8.
test('subtab is accepted only as true on a heading without when, at most 8 per library', () => {
  const heading = { type: 'heading', label: 'Audio', subtab: true };
  assert.deepEqual(componentMetadataErrors({ componentLibrary: { parameters: { ...kinds.componentLibrary!.parameters, audio: heading as never } } }), []);
  const bad = (name: string, parameter: object) => componentMetadataErrors({ componentLibrary: { parameters: { ...kinds.componentLibrary!.parameters, [name]: parameter as never } } }).map(e => e.field);
  assert.deepEqual(bad('a', { ...heading, subtab: false }), ['componentLibrary.parameters.a']);
  assert.deepEqual(bad('a', { ...heading, subtab: 'yes' }), ['componentLibrary.parameters.a']);
  assert.deepEqual(bad('a', { ...heading, when: { several: 'on' } }), ['componentLibrary.parameters.a']);
  assert.deepEqual(bad('a', { type: 'toggle', label: 'A', default: 'on', subtab: true }), ['componentLibrary.parameters.a']);
  const tabs = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`tab${i}`, { ...heading, label: `Tab ${i}` }]));
  assert.deepEqual(componentMetadataErrors({ componentLibrary: { parameters: tabs(8) as never } }), []);
  assert.deepEqual(componentMetadataErrors({ componentLibrary: { parameters: tabs(9) as never } }).map(e => e.field), ['componentLibrary.parameters.tab8']);
});

test('several-of values split on the bar and toggles read on or off', () => {
  assert.deepEqual(componentSeveralValues('a|b'), ['a', 'b']);
  assert.deepEqual(componentSeveralValues(''), []);
  assert.equal(componentToggleOn('on'), true);
  assert.equal(componentToggleOn('off'), false);
});

test('a consuming app gets settings for every kind with a value and none for headings', () => {
  const consumer: ComponentMetadata = { componentLibraries: { 'bundled:voice-assistant': { props: {} } }, componentSettings: { 'bundled:voice-assistant': { several: 'off', load: 'zzz' } } };
  const [group] = resolveComponentGroups(consumer, new Map([['bundled:voice-assistant', { name: 'Voice Assistant', componentLibrary: kinds.componentLibrary }]]));
  assert.deepEqual(group.values, { several: 'off', load: 'a|b', model: 'gpu' });
  assert.ok('understanding' in group.parameters);
});

// A choice may offer only what a several-of sibling has chosen (Spoken language among the chosen Languages).
const following = { parameters: {
  languages: { type: 'several', label: 'Languages', default: 'en|ru|uk', options: [{ value: 'en', label: 'English' }, { value: 'ru', label: 'Russian' }, { value: 'uk', label: 'Ukrainian' }] },
  spoken: { type: 'choice', label: 'Spoken language', default: 'auto', optionsFrom: 'languages',
    options: [{ value: 'auto', label: 'Detect automatically' }, { value: 'en', label: 'English' }, { value: 'ru', label: 'Russian' }, { value: 'uk', label: 'Ukrainian' }] },
} } as const;

test('a choice that follows a several-of offers only its chosen values, and a value it no longer holds reads as the default', () => {
  const offered = (values: Record<string, string>) => componentOptionsOffered(following.parameters, 'spoken', values).map(o => o.value);
  assert.deepEqual(offered({ languages: 'en|ru|uk' }), ['auto', 'en', 'ru', 'uk']);
  assert.deepEqual(offered({ languages: 'uk|en' }), ['auto', 'en', 'uk'], 'in the choice\'s own order, with the option the sibling does not declare');
  assert.deepEqual(offered({}), ['auto', 'en', 'ru', 'uk'], 'no value yet reads as the sibling\'s default');
  assert.deepEqual(componentOptionsOffered(following.parameters, 'languages', { languages: 'en' }).map(o => o.value), ['en', 'ru', 'uk']);
  assert.deepEqual(componentValuesOffered(following.parameters, { languages: 'en|ru', spoken: 'uk' }), { languages: 'en|ru', spoken: 'auto' });
  assert.deepEqual(componentValuesOffered(following.parameters, { languages: 'en|ru', spoken: 'ru' }), { languages: 'en|ru', spoken: 'ru' });
  const consumer: ComponentMetadata = { componentLibraries: { 'bundled:voice-assistant': { props: {} } }, componentSettings: { 'bundled:voice-assistant': { languages: 'en', spoken: 'uk' } } };
  const [group] = resolveComponentGroups(consumer, new Map([['bundled:voice-assistant', { name: 'Voice Assistant', componentLibrary: following }]]));
  assert.deepEqual(group.values, { languages: 'en', spoken: 'auto' });
});

test('optionsFrom is accepted only on a choice naming a several-of sibling, with a default that sibling does not declare', () => {
  assert.deepEqual(componentMetadataErrors({ componentLibrary: following }), []);
  const other = { type: 'choice', label: 'Other', default: 'a', options: [{ value: 'a', label: 'A' }] };
  const bad = (spoken: object) => componentMetadataErrors({ componentLibrary: { parameters: { ...following.parameters, other, spoken: { ...following.parameters.spoken, ...spoken } } as never } }).map(e => e.field);
  assert.deepEqual(bad({ optionsFrom: 'missing' }), ['componentLibrary.parameters.spoken']);
  assert.deepEqual(bad({ optionsFrom: 'spoken' }), ['componentLibrary.parameters.spoken']);
  assert.deepEqual(bad({ optionsFrom: 'other' }), ['componentLibrary.parameters.spoken'], 'only a several-of holds chosen values');
  assert.deepEqual(bad({ default: 'en' }), ['componentLibrary.parameters.spoken'], 'a default the sibling may drop cannot be the fallback');
  assert.deepEqual(bad({ type: 'several', default: 'auto' }), ['componentLibrary.parameters.spoken'], 'only a choice follows another setting');
});

test('a library\'s own label names its settings for a consuming app, and its app name does without one', () => {
  const consumer: ComponentMetadata = { componentLibraries: { 'bundled:voice-assistant': { props: {} } } };
  const groups = (componentLibrary: ComponentMetadata['componentLibrary']) => resolveComponentGroups(consumer, new Map([['bundled:voice-assistant', { name: 'Voice Assistant', componentLibrary }]]));
  assert.equal(groups({ ...kinds.componentLibrary!, label: 'Voice' })[0].label, 'Voice');
  assert.equal(groups(kinds.componentLibrary)[0].label, 'Voice Assistant');
  assert.deepEqual(componentMetadataErrors({ componentLibrary: { ...kinds.componentLibrary!, label: ' ' } }).map(e => e.field), ['componentLibrary']);
  assert.deepEqual(groups({ ...kinds.componentLibrary!, label: '' }), [], 'a library with a blank label exposes nothing rather than an unnamed tab');
});
