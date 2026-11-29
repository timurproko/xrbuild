// Minimal non-executable PE image for dependency-table tests, not a device/runtime binary.
export function peFixture(imports: string[] = [], delayImports: string[] = [], moduleName?: string): Buffer {
  const bytes = Buffer.alloc(4096);
  bytes.write('MZ'); bytes.writeUInt32LE(128, 0x3c); bytes.write('PE\0\0', 128, 'latin1');
  bytes.writeUInt16LE(1, 134); bytes.writeUInt16LE(240, 148);
  const optional = 152, data = optional + 112, section = optional + 240;
  bytes.writeUInt16LE(0x20b, optional); bytes.writeUInt32LE(16, data - 4);
  bytes.writeUInt32LE(0x1000, section + 12); bytes.writeUInt32LE(3584, section + 16); bytes.writeUInt32LE(512, section + 20);
  let strings = 2048;
  for (const [index, names, start, width, nameOffset] of [[1, imports, 512, 20, 12], [13, delayImports, 1024, 32, 4]] as const) {
    if (!names.length) continue;
    bytes.writeUInt32LE(start - 512 + 0x1000, data + index * 8); bytes.writeUInt32LE((names.length + 1) * width, data + index * 8 + 4);
    names.forEach((name, i) => { if (index === 13) bytes.writeUInt32LE(1, start + i * width); bytes.writeUInt32LE(strings - 512 + 0x1000, start + i * width + nameOffset); bytes.write(name + '\0', strings, 'ascii'); strings += name.length + 1; });
  }
  if (moduleName) {
    // A real PE export directory names its own module, even when its only public API is the host ABI.
    bytes.writeUInt32LE(1600 - 512 + 0x1000, data); bytes.writeUInt32LE(40, data + 4);
    bytes.writeUInt32LE(2800 - 512 + 0x1000, 1600 + 12);
    bytes.write(moduleName + '\0', 2800, 'ascii');
  }
  return bytes;
}
