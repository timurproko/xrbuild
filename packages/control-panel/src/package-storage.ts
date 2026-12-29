const WINDOWS_DEVICE = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

function checkedSegment(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0 || Buffer.byteLength(value, 'utf8') > 64 ||
      /[\\/:*?"<>|\x00-\x1f]/.test(value) || /^\.+$/.test(value) || /[. ]$/.test(value) || WINDOWS_DEVICE.test(value)) {
    throw new Error(`${label} must be a safe Windows folder name of at most 64 UTF-8 bytes`);
  }
  return value;
}

const cyrillicLetter = (value: string) => [...value].some(char => /\p{Script=Cyrillic}/u.test(char) && /\p{Letter}/u.test(char));

export function checkedDomain(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  const domain = checkedSegment(value, 'Domain');
  if (cyrillicLetter(domain)) throw new Error('Domain must not contain Cyrillic letters');
  return domain;
}

export function checkedWindowsPackageTitle(title: string, packageId: string): void {
  if ([title, packageId].some(value => Buffer.byteLength(value, 'utf8') > 64 || cyrillicLetter(value))) {
    throw new Error(`Package title ${JSON.stringify(title)} and package ID must not contain Cyrillic letters or exceed 64 UTF-8 bytes`);
  }
}

export interface PackageStorage {
  version: 1;
  domain: string | null;
  packageId: string;
}

export function checkedPackageStorage(domain: unknown, packageId: unknown): PackageStorage {
  const normalizedDomain = checkedDomain(domain);
  const id = checkedSegment(packageId, 'Package ID');
  if (normalizedDomain === null && id.toLowerCase() === 'host') {
    throw new Error('Host is reserved for the standalone host');
  }
  return { version: 1, domain: normalizedDomain, packageId: id };
}
