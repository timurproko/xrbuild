import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
await fs.mkdir('dist',{recursive:true});
await fs.copyFile('index.html','dist/index.html');
await fs.writeFile('dist/asset-marker.json',JSON.stringify({marker:'bundled-check-'+randomUUID()}));
