import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultIco, defaultIcon, icoFromPngs, isIconColor, isIconShape } from '../src/icon.ts';

test('default icon: blue by default, another colour on request, same size and format', () => {
  const blue = defaultIcon(64), green = defaultIcon(64, 'green');
  assert.deepEqual(defaultIcon(64, 'blue'), blue);
  assert.notDeepEqual(green, blue);
  assert.equal(green.readUInt32BE(16), 64);  // IHDR width
  assert.ok(isIconColor('teal') && !isIconColor('pink') && !isIconColor('toString'));
});

test('default icon: selectable shapes', () => {
  const sphere = defaultIcon(64);
  for (const shape of ['cube', 'diamond', 'hexagon'] as const) assert.notDeepEqual(defaultIcon(64, 'blue', shape), sphere);
  assert.ok(isIconShape('diamond') && !isIconShape('triangle'));
});

test('.ico: one PNG image per size, 256 written as 0', () => {
  const ico = icoFromPngs([{ size: 16, png: Buffer.from('a') }, { size: 256, png: Buffer.from('bcd') }]);
  assert.equal(ico.readUInt16LE(2), 1, 'type icon');
  assert.equal(ico.readUInt16LE(4), 2, 'two images');
  assert.equal(ico[6], 16);
  assert.equal(ico[6 + 16], 0, '256 px');
  assert.equal(ico.readUInt32LE(6 + 16 + 8), 3, 'second image size');
  assert.equal(ico.subarray(ico.readUInt32LE(6 + 16 + 12)).toString(), 'bcd');
  assert.equal(defaultIco().readUInt16LE(4), 6, 'the host icon has six sizes');
});

// The default icon sits on whatever is behind it (an app card in any state, a browser tab, a package tile), like an
// app's own icon: RGBA, transparent outside the shape, opaque inside, with a soft edge. Only the host .ico keeps its tile.
test('default icon: transparent background, opaque shape, every colour and shape', async () => {
  const { inflateSync } = await import('node:zlib');
  const decode = (png: Buffer) => {
    const idat: Buffer[] = []; let at = 8, type = 0;
    while (at < png.length) { const length = png.readUInt32BE(at), name = png.toString('latin1', at + 4, at + 8);
      if (name === 'IHDR') type = png[at + 8 + 9]; if (name === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + length)); at += 12 + length; }
    return { type, data: inflateSync(Buffer.concat(idat)) };
  };
  const size = 64, alpha = (data: Buffer, x: number, y: number) => data[y * (1 + size * 4) + 1 + x * 4 + 3];
  for (const shape of ['sphere', 'cube', 'diamond', 'hexagon'] as const) for (const color of ['blue', 'green', 'red'] as const) {
    const { type, data } = decode(defaultIcon(size, color, shape));
    assert.equal(type, 6, `${color} ${shape} is RGBA`);
    for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1], [1, size / 2]]) assert.equal(alpha(data, x, y), 0, `${color} ${shape}: transparent at ${x},${y}`);
    assert.equal(alpha(data, size / 2, size / 2), 255, `${color} ${shape}: the shape is opaque`);
  }
  const { type } = decode(defaultIcon(size, 'blue', 'sphere', { tile: true }));
  assert.equal(type, 2, 'the host .ico images keep the opaque tile');
});
