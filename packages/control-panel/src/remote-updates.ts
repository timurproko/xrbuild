// Discovery never fetches, inspects dirty files, or changes refs/index/worktrees. An offer it finds is published only once
// `prepare` (the panel's Update list read, which fetches origin's default branch) has read the list that offer opens.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { endSuspendedLeftovers, killTree } from './jobs.ts';

export const REMOTE_UPDATE_INTERVAL_MS = 5 * 60_000;
/** The wait before the first retry of a list read that failed; each further failure doubles it, up to the check interval. */
export const LIST_RETRY_MS = 30_000;
export type RemoteGit = (args: string[], cwd: string, signal: AbortSignal) => Promise<{code:number;output:string}>;
export interface RemoteTip { available: boolean; branch: string; tip: string; checkedMs: number }
export interface RemoteUpdateStatus { available: boolean; core: RemoteTip | null; workspace: RemoteTip | null }
/** Reads the list a found offer opens; true once a list covering it is read. A job's start aborts `signal`. */
export type PrepareOffer = (status: RemoteUpdateStatus, signal: AbortSignal) => Promise<boolean>;

/** Sweeps for what cancelled checks left suspended. Shutdown waits for them, as the panel's exit would end them too. */
const leftoverSweeps=new Set<Promise<void>>();

/**
 * Abort/timeout resolves only after the child has exited, so job admission can drain it. A process the ended tree left
 * suspended holding the output is ended afterwards, so the answer never waits for that Windows process search.
 */
export const remoteGit = (args:string[], cwd:string, signal:AbortSignal, timeoutMs=8000):Promise<{code:number;output:string}> => new Promise(resolve => {
  if (signal.aborted) { resolve({code:1,output:''});return; }
  const startedMs=Date.now();
  const child = spawn('git', ['-c', 'credential.interactive=false', ...args], {
    cwd, windowsHide:true, detached:process.platform!=='win32', stdio:['ignore','pipe','pipe'],
    env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never',
      GIT_SSH_COMMAND:process.env.GIT_SSH_COMMAND ?? 'ssh -oBatchMode=yes -oConnectTimeout=5'},
  });
  let output='', failed=false, exited=false, settled=false, drained=false;
  // The tree's processes were all alive until the later of these, so the sweep takes nothing created after it.
  let exitedMs=0, endedMs=0, ended:number[]=[];
  let cleanup:Promise<void>=Promise.resolve();
  const finish = (code:number) => {
    if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',abort);
    resolve({code:failed?1:code,output});
  };
  const drainCancelled = async () => {
    await cleanup;
    if(!failed||!exited||drained)return;drained=true;
    // A pipe whose last writer has exited reaches end of file in the turn that reports the exit.
    await new Promise(resolve=>setImmediate(resolve));
    const held=[child.stdout,child.stderr].some(stream=>!stream.readableEnded);
    // Windows helpers/siblings can retain inherited pipe handles after Git exits. They must not
    // keep admission queued forever: tree cleanup and the owned process exit are the fence, not EOF.
    child.stdout.destroy();child.stderr.destroy();finish(1);
    if(!held||process.platform!=='win32'||!child.pid)return;
    const sweep=endSuspendedLeftovers({tree:[child.pid,...ended],fromMs:startedMs,toMs:Math.max(exitedMs,endedMs)});
    leftoverSweeps.add(sweep);void sweep.then(()=>leftoverSweeps.delete(sweep));
  };
  const abort = () => {
    if(failed)return;failed=true;
    // Git may own an SSH/HTTP helper: cancellation must stop that tree, not orphan a network request.
    if(!exited) {
      if(process.platform==='win32'&&child.pid) {
        cleanup=killTree(child.pid).then(named=>{ended=named;endedMs=Date.now();if(!exited)child.kill();});
      } else { try { process.kill(-child.pid!, 'SIGKILL'); } catch { child.kill(); } }
    }
    void drainCancelled();
  };
  const timer=setTimeout(abort,timeoutMs);
  signal.addEventListener('abort',abort,{once:true});
  child.stdout.setEncoding('utf8').on('data',(chunk:string)=>{ if(output.length<65536)output+=chunk;else abort(); });
  child.stderr.resume();
  child.on('error',()=>{failed=true;if(!child.pid){exited=true;void drainCancelled();}});
  child.on('exit',()=>{exited=true;exitedMs=Date.now();if(failed)void drainCancelled();});
  child.on('close',async code=>{await cleanup;finish(code??1);});
});
const canonical = async (dir:string) => {
  const value=path.resolve(await fs.realpath(dir).catch(()=>dir));
  return process.platform==='win32'?value.toLowerCase():value;
};
export async function discoverRemoteTip(dir:string, signal:AbortSignal, git:RemoteGit=remoteGit):Promise<RemoteTip|null> {
  const read=async(args:string[])=>{if(signal.aborted)throw new Error('cancelled');const value=await git(args,dir,signal);if(signal.aborted)throw new Error('cancelled');return value;};
  const top=await read(['rev-parse','--show-toplevel']);
  if(top.code!==0||await canonical(top.output.trim())!==await canonical(dir))return null;
  const head=await read(['rev-parse','--verify','HEAD']);
  if(head.code!==0||! /^[0-9a-f]{40,64}$/.test(head.output.trim()))return null;
  const remote=await read(['ls-remote','--symref','origin','HEAD']);
  if(remote.code!==0)return null;
  const branches=[...remote.output.matchAll(/^ref: refs\/heads\/([^\s]+)\tHEAD\r?$/gm)];
  const tips=[...remote.output.matchAll(/^([0-9a-f]{40,64})\tHEAD\r?$/gm)];
  if(branches.length!==1||tips.length!==1)return null;
  const tip=tips[0]![1]!,branch=branches[0]![1]!;
  const ancestry=tip===head.output.trim()?{code:0}:await read(['merge-base','--is-ancestor',tip,head.output.trim()]);
  // An unfetched advertised object is normally unknown locally. Availability isn't Update eligibility.
  if(![0,1,128].includes(ancestry.code))return null;
  return {available:ancestry.code!==0,branch,tip,checkedMs:Date.now()};
}

export class RemoteUpdates {
  status:RemoteUpdateStatus={available:false,core:null,workspace:null};
  git:RemoteGit=remoteGit;
  private controller:AbortController|null=null;
  private work:Promise<void>|null=null;
  private timer:ReturnType<typeof setInterval>|null=null;
  private due=0;
  private closed=false;
  private core:string;
  private workspace:string;
  private busy:()=>boolean;
  private changed:(status:RemoteUpdateStatus)=>void;
  /** Set by the panel so that Update shows only with its list read: a click then opens that list at once. */
  prepare:PrepareOffer|null=null;
  listRetryMs=LIST_RETRY_MS;
  private retryMs=0;
  private retryTimer:ReturnType<typeof setTimeout>|null=null;
  constructor(core:string,workspace:string,busy:()=>boolean,changed:(status:RemoteUpdateStatus)=>void) {
    this.core=core;this.workspace=workspace;this.busy=busy;this.changed=changed;
  }
  start():void {
    if(this.timer||this.closed)return;
    this.timer=setInterval(()=>void this.check(),REMOTE_UPDATE_INTERVAL_MS);this.timer.unref();
    void this.check();
  }
  /** Lifecycle notifications must not start discovery before the owning server starts. */
  checkWhenStarted(force=false):Promise<void> {
    return this.timer ? this.check(force) : Promise.resolve();
  }
  /**
   * The explicit Update has ended, having drained passive discovery, and proved these tips are already local. When it `moved`
   * a checkout, an offer for a checkout it did not prove is withheld: the list that offer opened was read before the Update
   * moved anything, and Update shows only with its list read. The check that follows the Update offers it again once it has
   * read the list anew. An Update that moved nothing leaves that list, and so the offers it did not prove, as they were.
   */
  recordApplied(tips: Partial<Pick<RemoteUpdateStatus, 'core' | 'workspace'>>, moved = false): void {
    if (this.closed || (!moved && !tips.core && !tips.workspace)) return;
    const withheld = (tip: RemoteTip | null) => moved && tip?.available ? { ...tip, available: false } : tip;
    this.publish(tips.core ?? withheld(this.status.core), tips.workspace ?? withheld(this.status.workspace));
  }
  private publish(core: RemoteTip | null, workspace: RemoteTip | null): void {
    this.status = { core, workspace, available: !!(core?.available || workspace?.available) };
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null; this.retryMs = 0;
    this.changed(this.status);
  }
  /** A list read that failed is tried again quietly; meanwhile the published status, an earlier offer included, stays. */
  private retryList(): void {
    if (this.closed || this.retryTimer) return;
    this.retryMs = Math.min(this.retryMs ? this.retryMs * 2 : this.listRetryMs, REMOTE_UPDATE_INTERVAL_MS);
    this.retryTimer = setTimeout(() => { this.retryTimer = null; void this.check(true); }, this.retryMs);
    this.retryTimer.unref();
  }
  check(force=false):Promise<void> {
    if (this.closed) return Promise.resolve();
    if (this.busy()) {
      if (force) this.due = 0;
      return Promise.resolve();
    }
    if(this.work)return this.work;
    if(!force&&Date.now()<this.due)return Promise.resolve();
    this.due=Date.now()+REMOTE_UPDATE_INTERVAL_MS;
    const controller=new AbortController();this.controller=controller;
    this.work=(async()=>{
      try {
        const same=await canonical(this.core)===await canonical(this.workspace);
        const core=await discoverRemoteTip(this.core,controller.signal,this.git);
        const workspace=same?core:await discoverRemoteTip(this.workspace,controller.signal,this.git);
        if(controller.signal.aborted)return;
        // An offline failure retains only prior knowledge with its original check time.
        const found={core:core ?? this.status.core,workspace:workspace ?? this.status.workspace};
        const offered={...found,available:!!(found.core?.available||found.workspace?.available)};
        // Only a check that reached origin reads a list; an offline one keeps what it last published.
        if((core||workspace)&&offered.available&&this.prepare&&!await this.prepare(offered,controller.signal).catch(()=>false)) {
          // A job's start (pause) set the next check due already; any other failure retries on its own.
          if(!controller.signal.aborted)this.retryList();
          return;
        }
        this.publish(found.core,found.workspace);
      } catch { /* Offline, authentication and cancellation are intentionally silent. */ }
      finally {this.controller=null;this.work=null;}
    })();
    return this.work;
  }
  /** Called synchronously when reserving a job. The queued job waits for the killed query to exit. */
  pause():Promise<void>|undefined {
    if(!this.work)return;
    this.due=0;this.controller?.abort();return this.work;
  }
  async close():Promise<void> {
    this.closed=true;if(this.timer)clearInterval(this.timer);this.timer=null;
    if(this.retryTimer)clearTimeout(this.retryTimer);this.retryTimer=null;
    await this.pause();
    await Promise.all(leftoverSweeps);
  }
}
