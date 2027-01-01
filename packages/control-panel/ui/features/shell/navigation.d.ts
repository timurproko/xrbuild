export { menuKeyboard } from '../../design-system/enhancers/menu-keyboard.js';
export interface ExternalToolLink {id:string;label:string;url:string;passPanelOrigin?:boolean}
export interface ManagedToolLink {id:string;label:string;route:string}
export type ToolLink=ExternalToolLink|ManagedToolLink;
export const MAINTENANCE_ACTIONS:readonly Readonly<{id:'restart'|'rebuild'|'update';label:string}>[];
export interface NavigationItem {id?:string;label?:string;href?:string;separator?:boolean;current:boolean}
export function panelOrigin(value:unknown):string|null;
export function panelDestination(origin:string,page:'projects'|'plugins'|'settings'|'hands'|'calibration'|'debug'|'design-system'|'rebuild'|'restart'|'update'):string;
export function toolDestination(url:string,origin:string,passPanelOrigin?:boolean):string;
export function managedToolDestination(route:string,origin:string):string;
export function isRestartingResponse(error:unknown):boolean;
export function isPanelUnavailable(error:unknown):boolean;
export function shouldReportNavigationError(error:unknown,panelFreshness:{outdated?:boolean}|null|undefined):boolean;
export function requestedNavigation(url:string):{page:'projects'|'plugins'|null;maintenance:'rebuild'|'restart'|'update'|null;job:number|null;cleanUrl:string};
export function navigationItems(origin:string,tools?:readonly ToolLink[],current?:string,options?:{maintenance?:boolean}):NavigationItem[];
export function renderNavigationMenu(menu:HTMLElement,options:{origin:string;tools?:readonly ToolLink[];current?:string;indicators?:boolean;maintenance?:boolean}):void;
export function renderRemoteUpdate(menu:HTMLElement,status:import('../../../src/remote-updates.ts').RemoteUpdateStatus|null|undefined):void;
export function isReplacementPanel(previous:{pid?:number;instanceId?:string}|null|undefined,ping:{app?:string;pid?:number;instanceId?:string}|null|undefined):boolean;
export function restartPanelInPlace(origin?:string,options?:{force?:boolean}):Promise<'resumed'|'reloading'|'restarting'|'busy'|'closed'|undefined>;
export function followPanelPreparation(origin?:string,state?:unknown):Promise<'resumed'|'reloading'|false|undefined>;
export function followPanelRestart(origin?:string,previous?:{instanceId?:string}):Promise<'resumed'|'reloading'|'restarting'|undefined>;
export function rebuildHostInPlace(origin?:string):Promise<void>;
export function updateInPlace(origin?:string):Promise<void>;
export function mountToolNavigation(button:HTMLElement,menu:HTMLElement,options:{origin:string;tools?:readonly ToolLink[];current:string;maintenance?:boolean;discover?:boolean}):(()=>void)&{setTools(tools:readonly ToolLink[]):void};
export function restartPanelWhenIdle(origin?:string,options?:{onWaiting?:(reason?:string)=>void;pause?:(ms:number)=>Promise<void>}):Promise<{refused?:string}|undefined>;
