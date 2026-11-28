// Parse PE imports without executing a provider, calling PATH tools or consulting the author's system.
export function peImports(bytes: Buffer): string[] {
  const u16 = (at: number) => { bounds(at, 2); return bytes.readUInt16LE(at); };
  const u32 = (at: number) => { bounds(at, 4); return bytes.readUInt32LE(at); };
  function bounds(at: number, size: number) { if (!Number.isSafeInteger(at) || at < 0 || at + size > bytes.length) throw new Error('malformed PE import table'); }
  if (bytes.subarray(0, 2).toString() !== 'MZ') throw new Error('library is not a PE image');
  const pe = u32(0x3c); bounds(pe, 24);
  if (bytes.toString('latin1', pe, pe + 4) !== 'PE\0\0') throw new Error('invalid PE signature');
  const sections = u16(pe + 6), optionalSize = u16(pe + 20), optional = pe + 24;
  const magic = u16(optional), data = optional + (magic === 0x20b ? 112 : magic === 0x10b ? 96 : 0);
  if (data === optional || sections > 96) throw new Error('unsupported PE image');
  bounds(optional, optionalSize); bounds(optional + optionalSize, sections * 40);
  const countAt = data - 4, count = u32(countAt);
  const offset = (rva: number) => {
    for (let i = 0; i < sections; i++) {
      const section = optional + optionalSize + i * 40, virtual = u32(section + 12), size = u32(section + 16);
      if (rva >= virtual && rva - virtual < size) { const at = u32(section + 20) + rva - virtual; bounds(at, 1); return at; }
    }
    throw new Error('PE import points outside image sections');
  };
  const string = (rva: number) => {
    const start = offset(rva), end = bytes.indexOf(0, start);
    if (end < start || end - start > 255) throw new Error('invalid PE library name');
    const name = bytes.toString('ascii', start, end);
    if (!/^[a-zA-Z0-9_.+-]+\.dll$/i.test(name)) throw new Error('nonportable PE library import');
    return name;
  };
  const names = new Set<string>();
  for (const [directory, width, nameIndex] of [[1, 20, 12], [13, 32, 4]]) {
    if (count <= directory) continue;
    if (data + directory * 8 + 8 > optional + optionalSize) throw new Error('truncated PE data directories');
    const rva = u32(data + directory * 8), size = u32(data + directory * 8 + 4);
    if (!rva && !size) continue;
    if (!rva || size < width || size > 1024 * 1024) throw new Error('invalid PE import directory');
    let terminated = false;
    for (let i = 0; i + width <= size; i += width) {
      const at = offset(rva + i); bounds(at, width);
      if (bytes.subarray(at, at + width).every(byte => byte === 0)) { terminated = true; break; }
      if (directory === 13 && u32(at) !== 1) throw new Error('unsupported delay import addressing');
      names.add(string(u32(at + nameIndex)));
    }
    if (!terminated) throw new Error('unterminated PE import table');
  }
  return [...names];
}

// Windows-provided DLLs only. Redistributable compiler/device runtimes must ship in the closure.
const SYSTEM = new Set(('kernel32 kernelbase ntdll user32 gdi32 gdi32full advapi32 shell32 shlwapi ole32 oleaut32 comdlg32 comctl32 uuid rpcrt4 ws2_32 mswsock winmm version setupapi cfgmgr32 hid winusb bcrypt bcryptprimitives crypt32 cryptbase secur32 sspicli normaliz imm32 uxtheme dwmapi dxgi d3d9 d3d11 d3d12 dwrite d2d1 windowscodecs opengl32 glu32 winhttp wininet dnsapi iphlpapi userenv profapi powrprof psapi dbghelp wintrust msvcrt ucrtbase avrt mf mfplat mfreadwrite mfuuid propsys runtimeobject windowsapp shcore pathcch winspool.drv wtsapi32 wldap32 authz netapi32 usp10 msimg32').split(' ').map(name => name.endsWith('.drv') ? name : `${name}.dll`));
export function systemLibrary(name: string): boolean {
  return SYSTEM.has(name.toLowerCase()) || /^(?:api|ext)-ms-win-[a-z0-9-]+\.dll$/i.test(name);
}
