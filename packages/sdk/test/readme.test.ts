// Public documentation examples use actual standalone runtime exports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as sdk from '../../runtime/src/index.ts';
const README = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = [...README.matchAll(/```(?:ts|js)\n([\s\S]*?)```/g)].map(m => m[1]).join('\n');
test('README imports from the neutral runtime exist', () => {
  const names = [...code.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@app\/runtime'/g)]
    .flatMap(m => m[1].split(',')).map(n => n.trim().replace(/^type\s+/, ''))
    .filter(n => n && !/^[A-Z]\w*(Options|Info|Message|Style|Event)$/.test(n));
  assert.ok(names.length > 0);
  for (const name of names) assert.ok(name in sdk, `README imports ${name}`);
});
test('README runtime members exist', () => {
  const members = new Set([...code.matchAll(/\bruntime\.(\w+)/g)].map(m => m[1]));
  const own = ['currentHands', 'sceneHands', 'currentEyes', 'fps', 'renderMs', 'handsObject', 'cursorObject', 'hands', 'view', 'pointer', 'interaction', 'channel', 'host', 'display', 'icon', 'debug'];
  for (const name of members) assert.ok(name in sdk.Runtime.prototype || own.includes(name), `README uses runtime.${name}`);
  for (const name of ['platform', 'onPlatform', 'handCapabilities', 'handStatus']) assert.ok(members.has(name) || README.includes(`runtime.${name}`));
});
