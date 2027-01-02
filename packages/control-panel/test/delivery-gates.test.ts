import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { test, type TestContext } from 'node:test';
import { digest } from '../src/package-content.ts';
import { deliveryFindings, verifyDelivery, pinnedVendorScan, pinnedVoicePathReview } from '../src/delivery-gates.ts';
import { scanDeliveryFile } from '../src/delivery-scan.ts';
import { peImports } from '../src/pe-imports.ts';
import { peFixture } from './pe.fixture.ts';

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'gates' });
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

test('app filename, text and binary branding are blocking with zero warning bypass', async t => {
  const f = await fixture(t), log: string[] = [];
  await f.write('app/xrb-brand.txt', 'XRBuild');
  await f.write('app/data.bin', Buffer.from('prefix\0XRBuild\0suffix', 'utf16le'));
  const findings = await deliveryFindings(f.root, f.declared);
  assert.equal(findings.length, 2); assert.ok(findings.every(finding => finding.severity !== 'warning'));
  await assert.rejects(verifyDelivery(f.root, f.declared, message => log.push(message)), /build-tool marker/);
  assert.deepEqual(log, []);
});

test('binary string context distinguishes protocol/random prefixes from real author paths', async t => {
  const f = await fixture(t);
  await f.write('runtime/resources.pak', Buffer.from([0xff, 0, 71, 58, 92, 0, 97, 58, 47, 0, 72, 58, 47, 0]));
  await f.write('runtime/chrome_elf.dll', Buffer.from('file://\0file:///\0H:\\o\\o.\0', 'latin1'));
  await f.write('runtime/platform.dat', Buffer.from('\\\\.\\pipe\\capture\0/tmp/__runtime_flag__\0'));
  await verifyDelivery(f.root, f.declared);
  for (const file of ['runtime/libcef.dll', 'runtime/dxil.dll']) {
    await f.write(file, 'C:\\Users\\author\\build\\compiler.cpp\0');
    assert.ok((await deliveryFindings(f.root, f.declared)).some(f => f.path === file && f.reason === 'absolute author path'), 'reviewed runtime names never exempt replacement bytes');
    await fs.unlink(path.join(f.root, file)); delete f.declared[file];
  }
  await f.write('runtime/chrome_elf.dll', Buffer.concat([Buffer.from('RSDS'), Buffer.alloc(20), Buffer.from('C:\\Users\\author\\build\\runtime.pdb\0')]));
  await assert.rejects(verifyDelivery(f.root, f.declared), /runtime\/chrome_elf.dll: absolute author path/);
  for (const source of ['C:\\Users\\author\\source.cpp', '\\\\?\\C:\\Users\\author\\source.cpp', '\\\\?\\UNC\\server\\share\\source.cpp']) {
    await f.write('runtime/chrome_elf.dll', Buffer.from(source + '\0', 'utf16le'));
    await assert.rejects(verifyDelivery(f.root, f.declared), /absolute author path/);
  }
  await f.write('app/path.js', 'const source="file:///C:/Users/author/source.js";');
  assert.ok((await deliveryFindings(f.root, f.declared)).some(f => f.path === 'app/path.js' && /author path/.test(f.reason)));
});

const hdrAsset = 'app/assets/environment.hdr';
const pixelNoise = [String.raw`pixels^\\Z\_pixelbytes` + '`rest', 'pixels`aa`' + String.raw`\\ImageNoise_\YZX`];
function hdrScanline({ width = 64, pixels = pixelNoise, metadata = '', tail = Buffer.alloc(0), bad = false, resolution = `-Y 1 +X ${width}`, eol = '\n', flat = false } = {}) {
  // One Radiance RGBE scanline, with a literal RLE packet per channel.
  const row = Buffer.alloc(4 + 4 * (width + 1), 0x80);
  row.set([2, 2, 0, width]);
  for (let channel = 0; channel < 4; channel++) {
    const offset = 4 + channel * (width + 1);
    row[offset] = bad && channel === 3 ? 0 : width;
    if (pixels[channel]) row.write(pixels[channel], offset + 1, width, 'latin1');
  }
  const header = ['#?RADIANCE', 'FORMAT=32-bit_rle_rgbe', ...(metadata ? [metadata.trimEnd()] : []), '', resolution, ''].join(eol);
  return Buffer.concat([Buffer.from(header), flat ? Buffer.concat([Buffer.from(pixels.join('\0'), 'latin1'), Buffer.alloc(width * 4 - pixels.join('\0').length)]) : row, tail]);
}

test('UNC-shaped substrings in binary pixels do not block delivery', async t => {
  const f = await fixture(t);
  await f.write(hdrAsset, hdrScanline());
  for (const profile of ['package', 'source'] as const) await verifyDelivery(f.root, f.declared, undefined, profile);
  const scan = await scanDeliveryFile(path.join(f.root, hdrAsset), hdrAsset, true, undefined, true);
  assert.equal(scan.author, false);
  // The new verdict must not silently change v1 supplier review digests.
  assert.deepEqual(scan.paths.map(finding => finding.value), [String.raw`\\Z\_pixelbytes`, String.raw`\\ImageNoise_\YZX`]);
});

test('printable RGBE packet counts and drive-shaped pixel fragments do not become author paths', async t => {
  const f = await fixture(t);
  const settings = { width: 34, pixels: [String.raw`\\Z\_pixelbytes^noise`, String.raw`pixels^Q:\abcde\qwerty^noise`] };
  const gates = async () => {
    for (const profile of ['package', 'source'] as const) await verifyDelivery(f.root, f.declared, undefined, profile);
  };
  for (const [first, second] of [['X', 'Y'], ['Y', 'X']]) for (const x of ['+', '-']) for (const y of ['+', '-']) {
    await f.write(hdrAsset, hdrScanline({ ...settings, resolution: `${x}${first}\t1  ${y}${second}\t34`, eol: '\r\n' }));
    await gates();
  }
  await f.write(hdrAsset, hdrScanline({ ...settings, resolution: '-Y 1  +X 34' }));
  await gates();
  const truncated = hdrScanline(settings).subarray(0, -1);
  await f.write(hdrAsset, truncated);
  await assert.rejects(gates(), /absolute author path/, 'truncated modern rasters get conservative scanning');
  await f.write(hdrAsset, hdrScanline({ ...settings, flat: true }));
  await assert.rejects(gates(), /absolute author path/, 'unrecognized flat rasters get conservative scanning');
  await f.write(hdrAsset, hdrScanline({ ...settings, bad: true }));
  await assert.rejects(gates(), /absolute author path/, 'an invalid later channel restores the ordinary scan');
  await f.write(hdrAsset, hdrScanline({ ...settings, pixels: ['XR Build', ...settings.pixels] }));
  await assert.rejects(gates(), /build-tool marker/, 'the raster is still scanned for non-path gates');
});

test('author paths in HDR metadata and appended data still block delivery', async t => {
  const f = await fixture(t);
  for (const [text, encoding] of [
    ['C:/Users/author/scene.blend', 'latin1'],
    ['/home/author/scene.blend', 'latin1'],
    [String.raw`\\server\author-share`, 'latin1'],
    [String.raw`source="\\server\author-share"`, 'latin1'],
    ['source`' + String.raw`\\server\author-share` + '`', 'latin1'],
    [String.raw`record^\\server\share\scene.blend`, 'latin1'],
    [String.raw`SOURCE=export|\\server\author-private-share|complete`, 'latin1'],
    [String.raw`SOURCE=export^\\server\author-private-share^complete`, 'latin1'],
    ['SOURCE=/home/alice', 'latin1'],
    [String.raw`\\server\share\scene.blend`, 'utf16le'],
  ] as const) {
    await f.write(hdrAsset, encoding === 'latin1' ? hdrScanline({ metadata: text.startsWith('SOURCE=') ? text : `SOURCE=${text}` }) : hdrScanline({ tail: Buffer.from(text + '\0', encoding) }));
    for (const profile of ['package', 'source'] as const) {
      assert.deepEqual(await deliveryFindings(f.root, f.declared, profile), [{ path: hdrAsset, reason: 'absolute author path' }], text);
    }
  }
});

test('large odd-offset UTF-16 resource strings are scanned without unaligned decoding', async t => {
  const f = await fixture(t), bytes = Buffer.alloc(1043706);
  Buffer.from('C:\\Users\\author\\private\\resource.bin\0', 'utf16le').copy(bytes, 1);
  await f.write('runtime/resources.pak', bytes);
  await assert.rejects(verifyDelivery(f.root, f.declared), /absolute author path/);
});

test('a plugin DLL with former xrb_ module or export names fails Build and Export alike', async t => {
  for (const profile of ['package', 'source'] as const) {
    const f = await fixture(t), name = 'xrb_input_tracker.dll';
    await f.write(`plugins/tracker/${name}`, peFixture(['KERNEL32.dll'], [], name));
    assert.ok((await deliveryFindings(f.root, f.declared, profile)).some(x => x.path === `plugins/tracker/${name}` && /build-tool marker.*in the file name: rename the file, or remove it if it is a leftover/.test(x.reason) && !x.severity), 'a marker in the name says how to clear it');
    const g = await fixture(t), renamed = peFixture([], [], 'app_input_tracker.dll');
    renamed.write('xrb_plugin_query\0xrb_input_create\0', 3000);
    await g.write('plugins/tracker/app_input_tracker.dll', renamed);
    assert.ok((await deliveryFindings(g.root, g.declared, profile)).some(x => x.path === 'plugins/tracker/app_input_tracker.dll' && /build-tool marker/.test(x.reason) && !/file name/.test(x.reason)), 'a marker inside the file is not blamed on its name');
  }
});

test('the host image has no branding exception, including its former compatibility names', async t => {
  const f = await fixture(t);
  await f.write('runtime/app-host.exe', 'XR Build host');
  assert.ok((await deliveryFindings(f.root, f.declared)).some(f => f.path === 'runtime/app-host.exe' && /marker/.test(f.reason) && !f.severity));
  await f.write('runtime/app-host.exe', 'Local\\XRBuildHost');
  await assert.rejects(verifyDelivery(f.root, f.declared), /build-tool marker/);
  for (const former of ['__XRB_HOST__', '__XRB_HAND_POLICY__', 'x-xrb-mesh-state', 'x-xrb-mesh-status', '[xrb-icon] ready', '&xrb-icon=', 'xrb_plugin_query', 'xrb_input_create', 'xrb_display_create', 'xrb_platform_create', '\\xrb-app.json', '\\xrb_*.dll']) {
    await f.write('runtime/app-host.exe', `__APP_HOST__ ${former}`);
    await assert.rejects(verifyDelivery(f.root, f.declared), /build-tool marker/, former);
  }
});

// The forms in which the short name reached a Station build: the host's plugin config block key, the inference
// runtime wrapper's export, the RTTI MSVC writes for a callback taking the SDK's host type, and the runtime's launch alias.
test('the short name fails the package check in each form a build carried it', async t => {
  const pe = (text: string | Buffer) => { const image = peFixture(['KERNEL32.dll']); (typeof text === 'string' ? Buffer.from(text, 'latin1') : text).copy(image, 3000); return image; };
  for (const [file, content] of [
    ['runtime/app-host.exe', '\0dataDir\0xrb\0pluginDir\0'],
    ['plugins/tracker/inference-runtime.dll', pe('\0OrtGetApiBase\0XrbOrtWrapperConfigure\0')],
    ['plugins/tracker/tracker.dll', pe('\0.?AV?$_Func_impl_no_alloc@V<lambda_883b88d239d8168b93ab071e6d30d8a4>@@XPEBUXrbHost@@@std@@\0')],
    ['plugins/tracker/tracker.dll', pe(Buffer.from('\0XrbHost\0', 'utf16le'))],
    ['app/assets/index.js', 'const s=e=>t.get(`app-preview-${e}`)??t.get(["xrb","preview",e].join("-"));'],
    ['app/assets/index.js', 'n.xrb={dataDir:o};'],
    ['app/assets/settings.json', '{"xrb":{"view":"3d"}}'],
    ['app/xrb.json', '{}'],
  ] as const) {
    const f = await fixture(t);
    await f.write(file, content);
    await assert.rejects(verifyDelivery(f.root, f.declared), /build-tool marker/, `${file}: ${JSON.stringify(String(content))}`);
  }
});

test('the short name rule passes chance letters in real vendor libraries and minified names', async t => {
  const f = await fixture(t), pe = (text: string) => { const image = peFixture(['KERNEL32.dll']); image.write(text, 3000, 'latin1'); return image; };
  // NUL-terminated runs read from a GPU math library, a depth camera library and an inference builder resource:
  // compressed bytes, not names.
  await f.write('plugins/tracker/gpu-math.dll', pe('\0$xrb \0'));
  await f.write('plugins/tracker/depth-camera.dll', pe('\0Xrb\0'));
  await f.write('plugins/tracker/inference-builder-resource.dll', pe('\0$xrb\0'));
  await f.write('app/assets/index.js', 'class P{constructor(){this.xrButton=null}}function g(xrb){return xrb+1}');
  await verifyDelivery(f.root, f.declared);
});

test('voice path reviews apply only to the exact package destination and public pinned bytes', () => {
  const file = 'app/voice-assets/commands-model/onnx-community/functiongemma-270m-it-ONNX/resolve/main/onnx/model_fp16.onnx';
  const sha = '16bf5d6e9249e11e52306a3dc7fc8a9b2e85eac1a7e3f9e884614d4eb6465b4c';
  assert.ok(pinnedVoicePathReview(file, sha));
  assert.equal(pinnedVoicePathReview(file, '0'.repeat(64)), undefined);
  assert.equal(pinnedVoicePathReview('app/voice-assets/other.onnx', sha), undefined);
  assert.equal(pinnedVoicePathReview('app/other/model_fp16.onnx', sha), undefined);
});

test('escaped Unicode character classes in generated scripts are not UNC paths', async t => {
  const f = await fixture(t);
  await f.write('app/assets/index.js', String.raw`const chars=RegExp("^[:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF]$");`);
  const scan = await scanDeliveryFile(path.join(f.root, 'app/assets/index.js'), 'app/assets/index.js', true, undefined, true);
  assert.equal(scan.author, false);
  assert.ok(scan.paths.length, 'v1 supplier-review findings remain unchanged');
  await verifyDelivery(f.root, f.declared);
  await f.write('app/assets/path.js', String.raw`const path="\\u00D6\\u00D8\\private\\source.js";`);
  await assert.rejects(verifyDelivery(f.root, f.declared), /absolute author path/);
});

test('neutral host and plugin names pass without warnings', async t => {
  const f = await fixture(t), lines: string[] = [];
  await f.write('runtime/app-host.exe', '__APP_HOST__ __APP_HAND_POLICY__ x-app-mesh-state [app-icon] ready app_plugin_query');
  const neutral = peFixture([], [], 'app_input_tracker.dll'); neutral.write('app_plugin_query\0app_input_create', 3000);
  await f.write('plugins/tracker/app_input_tracker.dll', neutral);
  await verifyDelivery(f.root, f.declared, line => lines.push(line));
  assert.deepEqual(lines, []);
});

test('neutral names never exempt author paths or other libraries', async t => {
  const f = await fixture(t);
  await f.write('runtime/app-host.exe', '__APP_HOST__');
  await f.write('runtime/other.dll', 'XRBuild');
  await f.write('runtime/app-host.exe', 'C:\\Users\\author\\host.cpp');
  const findings = await deliveryFindings(f.root, f.declared);
  assert.ok(findings.some(f => f.path === 'runtime/other.dll' && /marker/.test(f.reason)));
  assert.ok(findings.some(f => f.path === 'runtime/app-host.exe' && /author path/.test(f.reason)));
});

// Source: the captain's ask that a TensorRT build scan NVIDIA's nvinfer_10.dll and the sm89 builder resource without weakening the scan for our own files.
test('a pinned vendor scan excuses only the pinned marker and path inventory, never our own bytes', async t => {
  const f = await fixture(t);
  const chance = Buffer.concat([Buffer.alloc(64, 7), Buffer.from('Xrb-'), Buffer.alloc(64, 9)]);
  await f.write('plugins/tracker/nvinfer_builder_resource_sm89_10.dll', chance);
  const file = path.join(f.root, 'plugins/tracker/nvinfer_builder_resource_sm89_10.dll'), relative = 'plugins/tracker/nvinfer_builder_resource_sm89_10.dll';
  assert.equal((await scanDeliveryFile(file, relative)).marker, true);
  assert.equal((await scanDeliveryFile(file, relative, true, undefined, false, [], undefined, { marker: true })).marker, false);
  const named = path.join(f.root, 'plugins/tracker/xrbuild-helper.dll');
  await fs.writeFile(named, chance);
  assert.equal((await scanDeliveryFile(named, 'plugins/tracker/xrbuild-helper.dll', true, undefined, false, [], undefined, { marker: true })).marker, true, 'the file name keeps its marker check');

  const author = path.join(f.root, 'author');
  const inventory = Buffer.concat([Buffer.from('C:\\a\\b\\c\\d.pdb\0'), Buffer.from(`${author}\\secret\\x\0`)]);
  await fs.writeFile(path.join(f.root, 'big.dll'), inventory);
  const pinned = await scanDeliveryFile(path.join(f.root, 'big.dll'), 'plugins/tracker/big.dll', true, undefined, false, [author], undefined, { pathInventory: true });
  assert.equal(pinned.protectedAuthor, true, 'protected author roots are still found byte-wise');
  const credential = path.join(f.root, 'cred.dll');
  await fs.writeFile(credential, 'api_key = "abcdefgh12345678"');
  assert.equal((await scanDeliveryFile(credential, 'plugins/tracker/cred.dll', true, undefined, false, [], undefined, { marker: true })).sensitive, true);
});

test('only the exact pinned NVIDIA file name, folder and bytes get a pinned scan', () => {
  const nvinfer = 'd952ff9cfc9d6a0f7f545fdc38a2122eda3de1042658e6973d96bad93d280510';
  assert.deepEqual(pinnedVendorScan('plugins/input-tracker/tracker-2.0.0/nvinfer_10.dll', nvinfer), { pathInventory: true });
  assert.equal(pinnedVendorScan('plugins/input-tracker/tracker-2.0.0/nvinfer_10.dll', '0'.repeat(64)), undefined, 'other bytes under the same name');
  assert.equal(pinnedVendorScan('plugins/input-tracker/tracker-2.0.0/mine.dll', nvinfer), undefined, 'same bytes under another name');
  assert.equal(pinnedVendorScan('runtime/app-host.exe', nvinfer), undefined);
  assert.deepEqual(pinnedVendorScan('native/plugins/p/nvinfer_builder_resource_sm89_10.dll', 'd97cf6c3a0ef02c277970aa5b0aa605852eb762d501431006fb71f21dcbef2d5'), { marker: true });
});
