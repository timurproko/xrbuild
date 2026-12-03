import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUTO_FULLSCREEN_KEY, USER_AUTO_FULLSCREEN_KEY, allowAutoFullscreen, autoFullscreenStatus, REFRESH_POLICY_SCRIPT, chromeExecutable, chromePolicyScript, disallowAutoFullscreen, parsePolicyEntries } from '../src/browser-fullscreen-policy.ts';

const listing = (...values: string[]) => `\r\n${AUTO_FULLSCREEN_KEY}\r\n${values.map((v, i) => `    ${i + 1}    REG_SZ    ${v}`).join('\r\n')}\r\n`;

test('policy entries are read from reg query output', () => {
  assert.deepEqual([...parsePolicyEntries(listing('http://127.0.0.1:5181', 'https://example.test'))], [['1', 'http://127.0.0.1:5181'], ['2', 'https://example.test']]);
});

test('allowing automatic fullscreen keeps existing entries and adds the panel once', async () => {
  const elevated: string[] = [];
  let values = ['https://example.test'], refreshed = 0;
  const exec = async (command: string, args: string[]) => {
    if (args.at(-1) === REFRESH_POLICY_SCRIPT) { refreshed++; return ''; }
    if (command === 'powershell.exe') { elevated.push(args.at(-1)!); values = [...values, 'http://127.0.0.1:5192']; return ''; }
    return args[1] === AUTO_FULLSCREEN_KEY ? listing(...values) : listing();
  };
  assert.deepEqual(await allowAutoFullscreen('http://127.0.0.1:5192', { platform: 'win32', exec }), { added: true });
  assert.equal(elevated.length, 1);
  assert.equal(refreshed, 1, 'Chrome is told to reload its policies');
  assert.ok(elevated[0]!.startsWith(`Start-Process -FilePath reg.exe -ArgumentList @('add','${AUTO_FULLSCREEN_KEY}','/v','2','/t','REG_SZ','/d','http://127.0.0.1:5192','/f') -Verb RunAs -Wait`), elevated[0]);
  assert.match(AUTO_FULLSCREEN_KEY, /^HKLM\\Software\\Policies\\Google\\Chrome\\AutomaticFullscreenAllowedForUrls$/);
  assert.deepEqual(await allowAutoFullscreen('http://127.0.0.1:5192', { platform: 'win32', exec }), { added: false });
  assert.deepEqual(await autoFullscreenStatus('http://127.0.0.1:5192', { platform: 'win32', exec }), { supported: true, allowed: true });
});

test('only a local panel origin on Windows can be allowed', async () => {
  const exec = async () => listing();
  await assert.rejects(allowAutoFullscreen('https://example.test', { platform: 'win32', exec }), /local panel origin/);
  await assert.rejects(allowAutoFullscreen('http://127.0.0.1:5192', { platform: 'linux', exec }), /Windows only/);
  assert.deepEqual(await autoFullscreenStatus('http://127.0.0.1:5192', { platform: 'linux', exec }), { supported: false, allowed: false });
});

test('a declined administrator prompt reports that nothing changed', async () => {
  const exec = async (command: string) => command === 'powershell.exe' ? '' : listing();
  await assert.rejects(allowAutoFullscreen('http://127.0.0.1:5192', { platform: 'win32', exec }), /administrator prompt/);
});

test('removing automatic fullscreen deletes only this panel, in both policies, after one prompt', async () => {
  const elevated: string[] = [];
  let machine = ['https://example.test', 'http://127.0.0.1:5192'], user = ['http://127.0.0.1:5192'], refreshed = 0;
  const exec = async (command: string, args: string[]) => {
    if (args.at(-1) === REFRESH_POLICY_SCRIPT) { refreshed++; return ''; }
    if (command === 'powershell.exe') { elevated.push(args.at(-1)!); machine = machine.map(v => v === 'http://127.0.0.1:5192' ? '' : v); user = []; return ''; }
    return args[1] === AUTO_FULLSCREEN_KEY ? listing(...machine) : listing(...user);
  };
  assert.deepEqual(await disallowAutoFullscreen('http://127.0.0.1:5192', { platform: 'win32', exec }), { removed: true });
  assert.equal(elevated.length, 1);
  assert.equal(refreshed, 1, 'Chrome is told to reload its policies');
  assert.ok(elevated[0]!.includes(`reg delete ${AUTO_FULLSCREEN_KEY} /v 2 /f & reg delete ${USER_AUTO_FULLSCREEN_KEY} /v 1 /f`), elevated[0]);
  assert.ok(!elevated[0]!.includes('/v 1 /f & reg delete ' + USER_AUTO_FULLSCREEN_KEY + ' /v 2'), 'the other site stays');
  assert.deepEqual(await disallowAutoFullscreen('http://127.0.0.1:5192', { platform: 'win32', exec }), { removed: false });
});

test('the policy refresh signal is sent through Windows, without an administrator prompt', () => {
  assert.match(REFRESH_POLICY_SCRIPT, /RefreshPolicyEx\(\$true, 1\)/);
  assert.match(REFRESH_POLICY_SCRIPT, /RefreshPolicyEx\(\$false, 1\)/);
  assert.doesNotMatch(REFRESH_POLICY_SCRIPT, /RunAs/);
});

test('Chrome is found where Windows registers it', async () => {
  const queried: string[] = [];
  const exec = async (_command: string, args: string[]) => { queried.push(args[1]!); return `\r\n${args[1]}\r\n    (Default)    REG_SZ    C:\\Chrome\\chrome.exe\r\n`; };
  assert.equal(await chromeExecutable({ exec, exists: async () => true }), 'C:\\Chrome\\chrome.exe');
  assert.deepEqual(queried, ['HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe']);
});

test('Chrome policies open by pasting the address into the new tab Chrome opens', () => {
  const script = chromePolicyScript("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe");
  assert.ok(script.startsWith("& 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' 'chrome://policy';"), script);
  assert.match(script, /AppActivate\('New Tab - Google Chrome'\)/);
  assert.match(script, /Set-Clipboard -Value 'chrome:\/\/policy'.*SendKeys\('\^v\{ENTER\}'\).*Set-Clipboard -Value \$saved/);
  assert.ok(chromePolicyScript("C:\\it's\\chrome.exe").startsWith("& 'C:\\it''s\\chrome.exe'"));
});
