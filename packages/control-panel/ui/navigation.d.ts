export interface ExternalToolLink {id:string;label:string;url:string;passPanelOrigin?:boolean;glyph?:string}
export interface ManagedToolLink {id:string;label:string;route:string;glyph?:string}
export type ToolLink=ExternalToolLink|ManagedToolLink;
export const MAINTENANCE_ACTIONS:readonly Readonly<{id:'restart'|'rebuild'|'update';label:string}>[];
export function orderMaintenanceLabels(header:HTMLElement,order?:readonly string[]):void;
export interface NavigationItem {id?:string;label?:string;href?:string;glyph?:string;separator?:boolean;current:boolean}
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
export function renderRemoteUpdate(menu:HTMLElement,status:import('../src/remote-updates.ts').RemoteUpdateStatus|null|undefined,activate:()=>void):void;
export function isReplacementPanel(previous:{pid?:number;instanceId?:string}|null|undefined,ping:{app?:string;pid?:number;instanceId?:string}|null|undefined):boolean;
export function replaceActiveDocument(target?:{href:string;replace(url:string):void}):void;
export function restartPanelInPlace(origin?:string,options?:{force?:boolean}):Promise<'restarted'|'busy'|undefined>;
export function rebuildHostInPlace(origin?:string):Promise<void>;
export function updateInPlace(origin?:string):Promise<void>;
export function menuKeyboard(event:KeyboardEvent,menu:HTMLElement,close:()=>void):void;
export function mountToolNavigation(button:HTMLElement,menu:HTMLElement,options:{origin:string;tools?:readonly ToolLink[];current:string;maintenance?:boolean;discover?:boolean}):()=>void;
