import { createHash } from 'node:crypto';

const uuid = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const exact = new RegExp(`^xrbuild-log://v1/(${uuid})/(${uuid})/(report)$`);
const uuidOnly = new RegExp(`^${uuid}$`);
const checkId = /^[a-z0-9][a-z0-9-]{0,47}$/;
const maxBytes = 2 * 1024 * 1024;
export const fingerprint = data => createHash('sha256').update(data).digest('hex');

/** read is an already authorized reader rooted at one computer's diagnostics folder, never a URL opener. */
export async function resolveReport(read, request) {
  const match = typeof request === 'string' ? exact.exec(request) : null;
  if (!match && (typeof request !== 'object' || !request || !uuidOnly.test(request.source) || !request.build || request.build === 'unavailable' || !Number.isSafeInteger(request.after) || !Array.isArray(request.seen))) throw new Error('Invalid diagnostic reference or saved baseline.');
  const bounded = async key => {
    const bytes = await read(key);
    if (!(bytes instanceof Uint8Array) || bytes.byteLength > maxBytes) throw new Error('Unreadable diagnostic artifact.');
    return Buffer.from(bytes);
  };
  const source = JSON.parse((await bounded('source.json')).toString());
  if (source !== (match?.[1] ?? request.source)) throw new Error('Wrong diagnostic source.');
  const rows = JSON.parse((await bounded('index.json')).toString());
  if (!Array.isArray(rows) || rows.length > 100) throw new Error('Invalid finalized report index.');
  const eligible = rows.filter(r => r.source === source && uuidOnly.test(r.run) && checkId.test(r.check) && Number.isSafeInteger(r.start) && Number.isSafeInteger(r.finalized) && r.finalized >= Date.now()-30*86400000 && ['recorded','failed','incomplete','stopped','interrupted'].includes(r.outcome));
  const row = match ? eligible.find(r => r.run === match[2]) : eligible.filter(r => ['app','check','scope','platform','build'].every(k => typeof request[k] === 'string' && r[k] === request[k]) && r.start >= request.after && !request.seen.includes(r.run)).sort((a,b)=>b.finalized-a.finalized)[0];
  if (!row) throw new Error(match ? 'The exact saved run is unavailable or expired.' : 'No matching finalized run after the baseline.');
  const file = row.manifest?.find(f => f.id === 'report');
  if (!file || !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error('The saved run has no verified report.');
  const bytes = await bounded(`${row.check}/${row.run}/report.json`);
  if (file.bytes !== bytes.byteLength || fingerprint(bytes) !== file.sha256) throw new Error('Diagnostic artifact does not match the saved manifest.');
  const result = JSON.parse(bytes.toString());
  if (!['source','run','check','scope','app','build','platform','outcome','start','finalized'].every(k => result[k] === row[k])) throw new Error('Diagnostic artifact belongs to a different run.');
  return bytes;
}
