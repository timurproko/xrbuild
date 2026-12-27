import fs from 'node:fs/promises';
import path from 'node:path';

/** A short marker per observed device/installation, stored on this PC outside every workspace. */
export class HeadsetTermsHistory {
  private readonly directory: string;
  constructor(directory: string) { this.directory = directory; }
  private marker(key: string) {
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid headset installation identity');
    return path.join(this.directory, `${key}.done`);
  }
  has = (key: string) => fs.stat(this.marker(key)).then(stat => stat.isFile(), () => false);
  async remember(key: string) {
    const file = this.marker(key);
    await fs.mkdir(this.directory, { recursive:true });
    await fs.writeFile(file, '', { flag:'wx' }).catch(error => { if (error.code !== 'EEXIST') throw error; });
  }
}
