import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { digest } from '../src/package-content.ts';
import { deliveryFindings, verifyDelivery } from '../src/delivery-gates.ts';
import { peImports } from '../src/pe-imports.ts';
import { peFixture } from './pe.fixture.ts';

async function fixture(t: TestContext) {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'gates-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const declared: Record<string, string> = {};
  const write = async (file: string, data: string | Buffer, declare = true) => {
    const destination = path.join(root, file); await fs.mkdir(path.dirname(destination), { recursive: true }); await fs.writeFile(destination, data);
    if (declare) declared[file] = await digest(destination);
  };
  return { root, declared, write };
}

test('PE normal and delay imports resolve only in own folder, runtime or the OS', async t => {
  const f = await fixture(t);
  await f.write('plugins/tracker/tracker.dll', peFixture(['kernel32.dll', 'runtime.dll'], ['model.dll']));
  await f.write('plugins/tracker/runtime.dll', peFixture());
  await f.write('runtime/model.dll', peFixture());
  await verifyDelivery(f.root, f.declared);
  await f.write('plugins/tracker/tracker.dll', peFixture(['absent.dll', 'vcruntime140.dll']));
  const findings = await deliveryFindings(f.root, f.declared);
  assert.equal(findings.length, 2); assert.ok(findings.every(f => f.path === 'plugins/tracker/tracker.dll' && /unresolved library/.test(f.reason)));
  await f.write('plugins/tracker/tracker.dll', peFixture(['../outside.dll']));
  await assert.rejects(verifyDelivery(f.root, f.declared), /nonportable PE/);
});

test('malformed PE import directories fail closed', () => {
  assert.throws(() => peImports(Buffer.from('not a DLL')), /PE/);
  const bad = peFixture(['dependency.dll']); bad.writeUInt32LE(0xfffffff0, 512 + 12);
  assert.throws(() => peImports(bad), /outside/);
  const truncated = peFixture(['dependency.dll']).subarray(0, 530);
  assert.throws(() => peImports(truncated), /malformed/);
});

test('gates name missing, undeclared, modified, text, map and binary leaks', async t => {
  const f = await fixture(t);
  await f.write('app/index.html', 'safe'); await fs.unlink(path.join(f.root, 'app/index.html'));
  await f.write('app/extra.txt', 'safe', false);
  await f.write('app/change.txt', 'old'); await fs.writeFile(path.join(f.root, 'app/change.txt'), 'new');
  await f.write('app/main.js', 'import "@xr-build/sdk"');
  await f.write('app/main.js.map', '{"sources":["C:/Users/author/source.ts"]}');
  await f.write('app/data.bin', Buffer.from('prefix\0XRBuild\0suffix', 'utf16le'));
  await f.write('app/xrb-brand.txt', 'neutral');
  const findings = await deliveryFindings(f.root, f.declared);
  for (const file of ['app/index.html', 'app/extra.txt', 'app/change.txt', 'app/main.js', 'app/main.js.map', 'app/data.bin', 'app/xrb-brand.txt']) assert.ok(findings.some(f => f.path === file), file);
});

test('reviewed host branding and ABI exceptions never exempt author paths or other libraries', async t => {
  const f = await fixture(t);
  await f.write('runtime/xrb-host.exe', 'XR Build host');
  const provider = peFixture(); provider.write('xrb_plugin_query\0xrb_input_create', 3000);
  await f.write('plugins/tracker/xrb_input_tracker.dll', provider);
  await verifyDelivery(f.root, f.declared);
  await f.write('runtime/other.dll', 'XRBuild');
  await f.write('runtime/xrb-host.exe', 'C:\\Users\\author\\host.cpp');
  const findings = await deliveryFindings(f.root, f.declared);
  assert.ok(findings.some(f => f.path === 'runtime/other.dll' && /marker/.test(f.reason)));
  assert.ok(findings.some(f => f.path === 'runtime/xrb-host.exe' && /author path/.test(f.reason)));
});
