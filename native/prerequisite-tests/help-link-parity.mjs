// Run with a freshly built prerequisite-tests.exe and task-owned output folder.
// Before the shared-view change merges, pass its exact reviewed JS module as argv[4].
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const [exe, output, modulePath = path.resolve(import.meta.dirname, '../../packages/control-panel/ui/setup-help.js')] = process.argv.slice(2);
assert.ok(exe && output, 'supply native executable and task-owned scratch directory');
const { setupHelpLink } = await import(pathToFileURL(path.resolve(modulePath)));
const link = { text: 'Download here', url: 'https://example.org/models?version=1#archive' };
const cases = [{ absent: true }, ...[
  link, { ...link, text: ' Help ' }, { ...link, text: '\u00a0Help\ufeff' },
  { ...link, text: '\u{1f4e6}'.repeat(20) }, { ...link, text: 'x'.repeat(40) },
  ...['HTTPS://example.org/a%20b', 'https://example.org:443/', 'https://example.org:0/',
    'https://[::1]:8443/help', 'https://127.0.0.1/', 'https://example.org/#part',
    'https://example.org/?q=%25', 'https://example.org/%FF', 'https://example.org/' + 'a'.repeat(2028),
    'https://example.org/caf\u00e9', 'https://example.org/' + '\u{1f4e6}'.repeat(100),
    'https://xn--caf-dma.example/', 'https://caf\u00e9.example/', 'https://example.org./help',
    'https://127.1/', 'https://%65xample.org/', 'https://example.org:/help',
    'https://example.org:000443/', 'https://example.org:000000000000000000000443/',
    'https://999.1.1.1/', 'https://1.2.3.256/', 'https://example.123/', 'https://09/',
    'https://0x7f.1/', 'https://0xffffffff/', 'https://0x100000000/', 'https://4294967296/',
    'https://[::ffff:127.0.0.1]/', 'https://[::1]suffix/', 'https://[::1]:bad/',
    'https://example.org:12:34/', 'https://exa^mple.org/', 'https://exa|mple.org/',
    'https://exa%23mple.org/', 'https://exa%2fmple.org/', 'https://exa%5cmple.org/',
    'https://exa%C0%AFmple.org/', 'https://example.org/%FF']
    .map(url => ({ ...link, url })),
  null, [], [link], {}, { ...link, extra: true }, { url: link.url }, { text: link.text },
  { ...link, text: '' }, { ...link, text: 'x'.repeat(41) }, { ...link, text: '\u{1f4e6}'.repeat(21) },
  { ...link, text: '<b>Help</b>' }, { ...link, text: 'Help\nlink' }, { ...link, text: '\u00a0\ufeff' },
  ...['javascript:alert(1)', 'file:///archive.zip', 'data:text/html,test', 'http://example.org',
    '//example.org', '/models', 'https:', 'https:/example.org', 'https:///example.org', 'https://',
    'https://[bad', 'https://[]/', 'https://example.org:bad', 'https://example.org:65536/',
    'https://user:pass@example.org', 'https://@example.org', 'https://example.org/ bad',
    'https://example.org/\npath', 'https://example.org/\\path', 'https://example.org/%xx',
    'https://example.org/%0a', 'https://example.org/%7f', 'https://example.org/%',
    'https://example.org/"quoted', "https://example.org/'quoted", 'https://example.org/<tag>',
    'https://example.org/' + 'a'.repeat(2048), 'https://exa%20mple.org/', 'https://exa%mple.org/',
    'https://?q=1', 'https://#part']
    .map(url => ({ ...link, url })),
  ...Array.from({ length: 32 }, (_, i) => ({ ...link, url: link.url + String.fromCharCode(i) })),
  ...['\u007f', '\u00a0', '\u1680', '\u2000', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff']
    .map(space => ({ ...link, url: link.url + space })),
].map(value => ({ value }))];
const expected = cases.map(test => {
  try { return { accepted: true, helpLink: setupHelpLink(test.absent ? undefined : test.value) ?? null }; }
  catch { return { accepted: false }; }
});
await fs.mkdir(output, { recursive: true });
const input = path.join(output, 'help-contract.json');
await fs.writeFile(input, JSON.stringify(cases));
const actual = JSON.parse(execFileSync(exe, ['--help-contract', input], { encoding: 'utf8', timeout: 30000 }));
assert.equal(actual.length, cases.length);
for (let i = 0; i < cases.length; ++i) assert.deepEqual(actual[i], expected[i], JSON.stringify(cases[i]));
console.log(`passed ${cases.length} shared/native help-link cases`);
