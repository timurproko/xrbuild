import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';

export async function download(url, file, {expected, size, log, fetchImpl, signal}) {
  log(`Source: ${url}`);
  const response = await fetchImpl(url, {redirect: 'follow', signal});
  if (!response.ok || !response.body) throw Error(`Download failed (${response.status})`);
  const hash = createHash('sha256'), out = await fs.open(file, 'wx');
  let received = 0, reported = 0;
  try {
    for await (const chunk of response.body) {
      hash.update(chunk); received += chunk.length;
      if (received > size * 1.05) throw Error('Download is larger than the pinned release');
      await out.writeFile(chunk);
      const percent = Math.floor(received / size * 10) * 10;
      if (percent > reported) { reported = percent; log(`Downloaded ${percent}% (${Math.round(received / 1048576)} of ${Math.round(size / 1048576)} MB)`); }
    }
  } finally { await out.close(); }
  log('Verifying the SHA-256 checksum…');
  if (hash.digest('hex') !== expected) throw Error('Downloaded file does not match the pinned SHA-256; nothing was installed');
}
