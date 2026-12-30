export interface RebuildJob {
  id?:number;
  kind?:string;
  title?:string;
  step?:string|null;
  result?:{state?:string;summary?:string;restartRequired?:boolean;restart?:boolean;title?:string;repositoryLines?:string[];nextAction?:string;repositories?:Array<{role:string;roles?:string[];state:string;held?:string[];heldBackup?:{ref:string;files:string[]};merged?:{branch:string;commit:string};defaultBranch?:string|null;from?:string|null;to?:string|null;error?:string|null}>}|null;
  state:'queued'|'running'|'done'|'failed'|'cancelled';
  cancelled?:boolean;
  cancelling?:boolean;
  error?:string|null;
  lines?:string[];
}
export interface RebuildPresentation {
  state:'running'|'done'|'failed';
  step?:'check'|'fetch'|'lfs'|'pull'|'setup'|'rebuild';
  title:string;
  message:string;
  output:string;
  outputHidden?:boolean;
  running:boolean;
  succeeded:boolean;
  cancelled?:boolean;
}
export interface RebuildProgressController {
  element:HTMLDialogElement;
  setLogReader(callback:(job:RebuildJob|null,fallback:string)=>string|Promise<string>):void;
  setRecovery(callbacks:{retry?:()=>unknown;restart?:()=>unknown;cancel?:(jobId:number)=>unknown}):void;
  render(job:RebuildJob|null,error?:string):RebuildPresentation;
  show(job?:RebuildJob|null,error?:string):void;
  showReview(view:ReviewView,handlers:{update?():unknown;retry?():unknown;dismiss?():unknown}):void;
  close():void;
  dispose():void;
}
export function rebuildPresentation(job:RebuildJob|null,error?:string):RebuildPresentation;
export function rebuildProgressDialog(options?:{document?:Document;storage?:Storage|null;container?:HTMLElement;idPrefix?:string}):RebuildProgressController;
export interface JobProgressAction extends Pick<RebuildProgressController, 'show' | 'setLogReader' | 'setRecovery'> {
  readonly open:boolean;
  readonly hasOtherProgress:boolean;
  addRecovery(callbacks:Parameters<RebuildProgressController['setRecovery']>[0]):void;
  render(job:RebuildJob|null,error?:string):RebuildPresentation|undefined;
  close(options?:{restart?:boolean}):void;
}
export function reserveJobProgress():JobProgressAction;
export interface JobInPlaceOptions {reviewed?:{core?:string;workspace?:string};progress?:JobProgressAction;onRetry?:()=>unknown;onJob?:(job:RebuildJob)=>void;onComplete?:(job:RebuildJob)=>void;quiet?:boolean}
export const UPDATE_STEPS:readonly Readonly<{id:'check'|'fetch'|'lfs'|'pull'|'setup'|'rebuild';title:string;message:string}>[];
export function rebuildHostInPlace(origin?:string,options?:JobInPlaceOptions):Promise<RebuildJob|null>;
export function updateInPlace(origin?:string,options?:JobInPlaceOptions):Promise<RebuildJob|null>;
export function followStartedJobInPlace(origin:string,job:RebuildJob,options?:JobInPlaceOptions):Promise<RebuildJob|null>;
export interface UpdateRepoStatus {role:'core'|'workspace';available:boolean;reason:string|null;branch:string|null;upstream:string|null;ahead:number;behind:number;dirty:number;checkedMs:number|null;unfinished:boolean;sameAsCore?:boolean;held?:string[]}
export function updateTooltip(status:{core?:UpdateRepoStatus|null;workspace?:UpdateRepoStatus|null}|null,now?:number):string;
export function autoRestartsAfter(job:RebuildJob|null|undefined):boolean;
export interface IncomingChangeRecord {sha:string;name:string;body:string;at:string;pull:number|null}
export interface IncomingRepoRecord {role:'core'|'workspace';roles?:Array<'core'|'workspace'>;state:'ok'|'failed';error:string|null;defaultBranch:string|null;tip:string|null;unfinished?:boolean;changes:IncomingChangeRecord[]}
export interface IncomingReadRecord {checkedMs:number;repositories:IncomingRepoRecord[]}
export interface ReviewView {
  state:'running'|'idle'|'done'|'failed';
  title:string;
  message:string;
  groups:Array<{key:string;label:string;warning?:string;changes:Array<{sha:string;name:string;body:string;pull:number|null;ago:string}>}>;
  update:'ready'|'disabled'|null;
  updateTip?:string;
  retry:'primary'|'plain'|null;
  close:boolean;
}
export function reviewPresentation(input:{phase:'checking'|'result';read?:IncomingReadRecord|null;cached?:IncomingReadRecord|null;error?:string},now?:number):ReviewView;
export function reviewedCommits(read:IncomingReadRecord|null|undefined):{core?:string;workspace?:string};
