#!/usr/bin/env node
// Explicit offline maintenance only. Never imported/activated by panel discovery.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { recoverCapture } from './capture-recovery.mjs';
export async function main(args) {
  const {values}=parseArgs({args,options:{home:{type:'string'},id:{type:'string'},'offline-generation':{type:'string'}},strict:true,allowPositionals:false});
  if(!values.home||!values.id)throw new Error('Usage: recover.mjs --home <integration-home> --id <uuid> [--offline-generation <exact-generation>]');
  const result=await recoverCapture(values.home,values.id,{offlineGeneration:values['offline-generation']??null});return result.deleted?{id:result.id,deleted:true}:{id:result.id,durationSeconds:result.duration};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){main(process.argv.slice(2)).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.message);process.exitCode=1;});}
