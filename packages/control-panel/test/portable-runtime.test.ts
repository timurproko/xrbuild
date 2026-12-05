import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { nativeBuildRootLeak, verifyPortableNativeRuntime } from '../src/portable-native.ts';

async function scratch() {
  const base = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(base, { recursive: true });
  return fs.mkdtemp(path.join(base, 'portable-runtime-'));
}

test('native producer checks full encoded roots across chunks without treating retained branding as a root', async t => {
  const root = await scratch(); t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const file = path.join(root, 'sample.dll'), author = 'C:/Users/Build-Author/checkouts/engine';
  for (const [encoding, value, shift] of [
    ['utf8', 'c:\\USERS\\build-author\\checkouts\\engine\\object.cpp', 0],
    ['utf16le', author + '/object.cpp', 0],
    ['utf16le', author + '/object.cpp', 1],
    ['utf8', encodeURIComponent(author) + '%2Fobject.cpp', 0],
    ['utf16le', encodeURIComponent(author) + '%2Fobject.cpp', 1],
  ] as const) {
    await fs.writeFile(file, Buffer.concat([Buffer.alloc(1024 * 1024 - 15 + shift), Buffer.from(value, encoding)]));
    assert.equal(await nativeBuildRootLeak(file, [author]), true, `${encoding}/${shift}`);
  }
  const unicodeRoot = 'C:/Users/Example ü/checkouts';
  await fs.writeFile(file, Buffer.from(unicodeRoot + '/source.cpp', 'utf8'));
  assert.equal(await nativeBuildRootLeak(file, [unicodeRoot]), true, 'Unicode UTF-8 build root');
  await fs.writeFile(file, 'engine core third_party XR Build');
  assert.equal(await nativeBuildRootLeak(file, [author, REPO]), false);
  const cancelled = new AbortController(); cancelled.abort(new Error('stop native scan'));
  await assert.rejects(nativeBuildRootLeak(file, [author], cancelled.signal), /stop native scan/);
});

test('native producer scans package selection, not development/test output, with no authored-path exception', async t => {
  const root = await scratch(); t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  await fs.writeFile(path.join(root, 'app-host.exe'), 'retained development identity XR Build');
  await fs.writeFile(path.join(root, 'host-tests.exe'), 'C:\\Users\\build-author\\tests\\source.cpp');
  await verifyPortableNativeRuntime(root, [REPO]);
  await fs.writeFile(path.join(root, 'mesh-supervisor.exe'), 'D:\\absolute-source\\wrapper.cc');
  await assert.rejects(verifyPortableNativeRuntime(root, []), /mesh-supervisor.exe: absolute author\/build path/);
  await fs.writeFile(path.join(root, 'mesh-supervisor.exe'), 'clean helper');
  await fs.writeFile(path.join(root, 'app-host.exe'), Buffer.from('C:\\Users\\build-author\\static-library\\assert.cc', 'utf16le'));
  await assert.rejects(verifyPortableNativeRuntime(root, []), /app-host.exe: absolute author\/build path/);
});
