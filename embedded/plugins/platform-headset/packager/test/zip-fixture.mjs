// Test-only ZIP writer, independent of the production verifier. No SDK or signing required.
import fs from 'node:fs/promises';
import path from 'node:path';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
const crc32=bytes=>{let value=0xffffffff;for(const byte of bytes){value^=byte;for(let i=0;i<8;i++)value=value&1?(value>>>1)^0xedb88320:value>>>1;}return(value^0xffffffff)>>>0;};
export function zipFixture(entries,{deflate=false}={}){
 const locals=[],directory=[];let offset=0;
 for(const[name,value]of entries){
  const filename=Buffer.from(name),bytes=Buffer.isBuffer(value)?value:Buffer.from(value),compressed=deflate?deflateRawSync(bytes):bytes,method=deflate?8:0,crc=crc32(bytes);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(method,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(bytes.length,22);local.writeUInt16LE(filename.length,26);
  locals.push(local,filename,compressed);
  const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(0x800,8);central.writeUInt16LE(method,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(bytes.length,24);central.writeUInt16LE(filename.length,28);central.writeUInt32LE(offset,42);
  directory.push(central,filename);offset+=local.length+filename.length+compressed.length;
 }
 const central=Buffer.concat(directory),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,central,end]);
}
export async function assetEntries(assets){
 const entries=[];
 for(const name of Object.keys(assets.source.files))entries.push([`assets/source/${name}`,await fs.readFile(path.join(assets.source.root,name))]);
 if(assets.built)for(const name of Object.keys(assets.built.files))if(name.startsWith('app/'))entries.push([`assets/${name}`,await fs.readFile(path.join(assets.built.root,name))]);
 return entries;
}
export async function apkFixture(assets,options){return zipFixture([['AndroidManifest.xml','test-only manifest'],...await assetEntries(assets)],options);}

// Independent test reader for native AAPT2 evidence. No missing entries are synthesized.
export function unzipFixture(bytes){
 let end=bytes.length-22;while(end>=0&&bytes.readUInt32LE(end)!==0x06054b50)end--;
 if(end<0)throw Error('Test archive has no directory');
 const count=bytes.readUInt16LE(end+10),entries=[];let cursor=bytes.readUInt32LE(end+16);
 for(let i=0;i<count;i++){
  const method=bytes.readUInt16LE(cursor+10),size=bytes.readUInt32LE(cursor+20),length=bytes.readUInt16LE(cursor+28),local=bytes.readUInt32LE(cursor+42);
  const name=bytes.subarray(cursor+46,cursor+46+length).toString('utf8'),start=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28);
  const data=bytes.subarray(start,start+size);entries.push([name,method===8?inflateRawSync(data):data]);cursor+=46+length+bytes.readUInt16LE(cursor+30)+bytes.readUInt16LE(cursor+32);
 }
 return entries;
}
