// Secret tools never forward stdout/stderr (even on failure). Secrets enter only the child's private stdin.
import {spawn} from 'node:child_process';
import path from 'node:path';
export function toolEnvironment(extra={}){
 const env={};for(const key of ['SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','ComSpec'])if(process.env[key])env[key]=process.env[key];
 return {...env,...extra};
}
export function stopChild(child){
 if(process.platform==='win32'&&child.pid)spawn(path.join(process.env.SystemRoot??'C:/Windows','System32/taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}).on('error',()=>{child.kill();});
 else child.kill('SIGKILL');
}
export async function privateProcess(command,args,{input=Buffer.alloc(0),env=toolEnvironment(),signal,timeout=60000,spawnChild=spawn}={}){
 signal?.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const child=spawnChild(command,args,{env,windowsHide:true,stdio:['pipe','pipe','pipe'],shell:false});
  let failed=false,stopped=false;
  const stop=()=>{
   if(stopped)return;stopped=true;
   stopChild(child);
  };
  const timer=setTimeout(()=>{failed=true;stop();},timeout);
  signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
  // Drain, never retain or log sensitive tool output; arbitrary echoed fragments cannot escape redaction.
  let size=0;for(const stream of [child.stdout,child.stderr])stream.on('data',bytes=>{size+=bytes.length;if(size>1024*1024){failed=true;stop();}});
  child.stdin.on('error',()=>{});
  child.once('error',()=>{failed=true;});
  child.once('close',code=>{
   clearTimeout(timer);signal?.removeEventListener('abort',stop);
   if(signal?.aborted)reject(Error('Signing operation cancelled'));
   else if(failed||code!==0)reject(Error('Local signing tool failed; preserve the identity and check the configured toolchain.'));
   else resolve();
  });
  child.stdin.end(input);
 });
}
