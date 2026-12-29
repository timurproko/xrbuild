// APKs are ZIPs. Verify the delivered (post-signing) bytes, not merely a generated assets directory.
import {createHash} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
const MAX_ENTRY=256*1024*1024,MAX_TOTAL=512*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
const crc32=bytes=>{let crc=0xffffffff;for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);return(crc^0xffffffff)>>>0;};

export function sourceAssets(assets){
 if(!assets?.source)throw Error('Headset build requires the verified source assets');
 return assets.source;
}
export function assetInventory(assets){
 const files=new Map(),source=sourceAssets(assets);
 const add=(tree,relative,digest,target)=>{
  if(!relative||relative.includes('\\')||relative.includes('\0')||relative.includes(':')||relative.split('/').some(p=>!p||p==='.'||p==='..')||!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid verified asset path or digest');
  files.set(target,{tree,relative,hash:digest});
 };
 for(const[relative,digest]of Object.entries(source.files))add(source,relative,digest,`assets/source/${relative}`);
 if(assets.built){
  for(const[relative,digest]of Object.entries(assets.built.files))if(relative.startsWith('app/'))add(assets.built,relative,digest,`assets/${relative}`);
  if(!files.has('assets/app/index.html'))throw Error('Headset embedded build requires app/index.html');
 }
 return files;
}

/** APK ZIP64/multi-disk/encryption are unsupported; malformed or ambiguous content fails closed.
 * Read a bounded archive, locate members via the central directory (valid after APK v2 signing),
 * and hash actual decompressed entry bytes. Do not infer delivery from Gradle tasks or filenames.
 */
export function verifyApkAssets(bytes,assets){
 const expected=assetInventory(assets),seen=new Set();
 if(assets.association)expected.set('assets/assetlinks.json',{hash:hash(assets.association)});
 const fail=reason=>{throw Error(`Headset APK: ${reason}`);};
 if(!Buffer.isBuffer(bytes)||bytes.length<22||bytes.length>MAX_ENTRY)fail('invalid or oversized ZIP');
 let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(bytes.readUInt32LE(i)===0x06054b50&&i+22+bytes.readUInt16LE(i+20)===bytes.length){end=i;break;}
 if(end<0)fail('missing ZIP directory');
 const count=bytes.readUInt16LE(end+10),size=bytes.readUInt32LE(end+12),offset=bytes.readUInt32LE(end+16);
 if(bytes.readUInt16LE(end+4)||bytes.readUInt16LE(end+6)||bytes.readUInt16LE(end+8)!==count||count===0xffff||offset===0xffffffff||size===0xffffffff||offset+size!==end)fail('unsupported or invalid ZIP directory');
 let cursor=offset,total=0;
 for(let i=0;i<count;i++){
  if(cursor+46>end||bytes.readUInt32LE(cursor)!==0x02014b50)fail('invalid ZIP member');
  const flags=bytes.readUInt16LE(cursor+8),method=bytes.readUInt16LE(cursor+10),crc=bytes.readUInt32LE(cursor+16),compressed=bytes.readUInt32LE(cursor+20),length=bytes.readUInt32LE(cursor+24);
  const nameLength=bytes.readUInt16LE(cursor+28),extraLength=bytes.readUInt16LE(cursor+30),commentLength=bytes.readUInt16LE(cursor+32),local=bytes.readUInt32LE(cursor+42);
  const next=cursor+46+nameLength+extraLength+commentLength;
  if(next>end||bytes.readUInt16LE(cursor+34))fail('invalid ZIP member bounds');
  const rawName=bytes.subarray(cursor+46,cursor+46+nameLength),name=rawName.toString('utf8');
  if(!Buffer.from(name,'utf8').equals(rawName)||!name||name.includes('\\')||name.includes('\0')||name.startsWith('/')||name.split('/').some(p=>p==='.'||p==='..')||seen.has(name))fail(`ambiguous ZIP member ${name}`);
  seen.add(name);cursor=next;
  const entry=expected.get(name);
  if(!entry){if(((name.startsWith('assets/source/')||name.startsWith('assets/app/'))&&!name.endsWith('/'))||name==='assets/assetlinks.json')fail(`unexpected verified-tree asset ${name}`);continue;}
  if(flags&1||![0,8].includes(method)||length>MAX_ENTRY||compressed>MAX_ENTRY||local+30>offset||bytes.readUInt32LE(local)!==0x04034b50)fail(`unsupported ZIP member ${name}`);
  const localNameLength=bytes.readUInt16LE(local+26),localExtraLength=bytes.readUInt16LE(local+28),start=local+30+localNameLength+localExtraLength;
  if(start+compressed>offset||bytes.readUInt16LE(local+6)!==flags||bytes.readUInt16LE(local+8)!==method||!bytes.subarray(local+30,local+30+localNameLength).equals(rawName))fail(`inconsistent ZIP member ${name}`);
  if(!(flags&8)&&(bytes.readUInt32LE(local+14)!==crc||bytes.readUInt32LE(local+18)!==compressed||bytes.readUInt32LE(local+22)!==length))fail(`inconsistent ZIP sizes ${name}`);
  total+=length;if(total>MAX_TOTAL)fail('expanded assets exceed size limit');
  let content;
  try{const data=bytes.subarray(start,start+compressed);content=method===0?data:inflateRawSync(data,{maxOutputLength:Math.max(1,length)});}catch{fail(`cannot decompress ${name}`);}
  if(content.length!==length||crc32(content)!==crc||hash(content)!==entry.hash)fail(`verified asset hash mismatch ${name}`);
  expected.delete(name);
 }
 if(cursor!==end)fail('ZIP member count/size mismatch');
 if(expected.size)fail(`missing verified asset ${expected.keys().next().value}`);
 return true;
}
