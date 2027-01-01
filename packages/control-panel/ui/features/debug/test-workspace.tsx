import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal, flushSync } from 'react-dom';
import { Badge, Card, CardHeading, CollapseButton, Field, Flex, Grid, Icon, IconButton, Notice, Segmented, SegmentedButton, Select, SelectField, Sidebar, Spacer, Stack, Tabs } from '../../design-system/components/index.ts';
import { EmptyState, MenuItem, Popover } from '../../design-system/composites/index.ts';
import { SearchBar } from '../../design-system/composites/search-field.tsx';
import { SidebarItem, SidebarList, SidebarSection } from '../../design-system/composites/sidebar-list.tsx';
import { setHeaderRunStatus as setRunStatus } from '../shell/run-status.js';
import { testStatus } from './test-status.ts';
import { runControlTarget, setRunControlTarget, type RunControlHost } from '../../design-system/run-control-target.ts';
import { useStoredFlag, useStoredValue } from '../../shared/storage.ts';
import type { CheckItem, CheckRun, TestState } from '../../shared/models/debug-tests.ts';
import { RunModal, type RunResult } from './run-modal.tsx';
import { TestRunControl } from './run-control.tsx';
import { stepLabels } from './step-labels.ts';
import { HeadsetNeed } from '../apps/headset-status.tsx';
import { APP_ICON_FALLBACK, appIconSrc, type IconProject } from '../apps/app-icon.ts';
import { ConfirmDeleteAll, PathDialog, testApi, TestHistory } from './test-files.tsx';
import { keepSummary, keptSummary, prefetchPrerequisites, PrerequisiteRows, QuestReader, usePrerequisites, type QuestState } from './prerequisites.tsx';
import { freeBadge, prerequisiteSummary, type SummaryPill, type SummaryRow } from './prerequisite-summary.ts';
import { camera, testNeeds, wifiOnly } from './test-needs.ts';

type Project = { id: string; icon?: IconProject['icon']; manifest?: { kind?: string; name?: string; iconColor?: string; iconShape?: string; scripts?: {dev?:string}; appSettings?: {id:string;type:string}[] } };
type Props = { initial: TestState; projects: Project[]; host: HTMLElement; overlay: HTMLElement; controls: HTMLElement; notify(text: string): void };
const targets: Record<string,string> = {desktop:'Desktop',browser:'Browser',headset:'Headset'};
const groups = ['Headset','Desktop','Cross-platform'];
const group = (c: CheckItem) => c.platforms.length > 1 ? groups[2] : targets[c.platforms[0]];
const readList = (value: string|null): string[] => { try { const list = JSON.parse(value ?? '[]'); return Array.isArray(list) ? list.filter(v=>typeof v==='string') : []; } catch { return []; } };
const consoleDrawer = () => (document as Document & { xrbConsole?: { show(tab:string):void; hide():void } }).xrbConsole;
const VERB_HELD = { build: 'Build', prepare: 'Prepare', install: 'Install', verify: 'Verify', setup: 'Set up' } as const;
/** The Debug Tests test copy of an app (tools/pc-checks/preparation.mjs), which is never offered as the app to test. */
const testCopy = (id: string) => /(?:^|\/)pc-test-[0-9a-f]{12}$/.test(id);
function Workspace({initial,projects,host,overlay,controls,notify}:Props) {
  const [state,setState]=useState(initial), [mode,setMode]=useState(initial.active?'test':(location.hash === '#test' ? 'test' : sessionStorage.getItem('debug.mode') || 'overlay'));
  const [id,choose]=useState(initial.active?.check ?? sessionStorage.getItem('debug.tests.case') ?? 'inputs'),[part,setPart]=useState(initial.active?.part ?? 'all'),[platformChoice,setPlatformChoice]=useStoredValue('debug.tests.platform'),[foldedGroups,setFoldedGroups]=useStoredValue('debug.tests.folded');
  // The run the window last showed, and the result screen of a run that ended by itself, which stays until Close.
  const [lastRun,setLastRun]=useState<string|null>(null), [closedRun,setClosedRun]=useState<string|null>(null);
  const [returnCount,markReturn]=useState(0), caseList=useRef<HTMLDivElement>(null), revealCase=useRef(false);
  const [prerequisitesFolded,setPrerequisitesFolded]=useStoredFlag('debug.tests.prerequisitesCollapsed'), [quest,setQuest]=useState<QuestState|null>(null);
  const [app,setApp]=useState(initial.active?.app ?? localStorage.getItem('panel.selected') ?? ''), [search,setSearch]=useState<string|null>(null),[tab,setTab]=useState('steps'),[pathMenu,setPathMenu]=useState(false),[deleteAll,setDeleteAll]=useState(false),[pending,setPending]=useState(false),[linkError,setLinkError]=useState('');
  const revision=useRef(0), shown=useRef(0), asked=useRef(0), locked=useRef(false), searchBar=useRef<HTMLDivElement>(null), badge=useRef<HTMLSpanElement>(null), runControl=useRef<HTMLDivElement>(null);
  const run = state.active, spec = state.catalog.find(c=>c.id === (run?.check ?? id)) ?? state.catalog[0], selectedApp=projects.find(p=>p.id===app);
  // The catalog names each test's platforms: a one-platform test fixes it, and a test with several keeps the person's last
  // choice among them. A running test keeps the platform it started on.
  const platform = run?.platform ?? (spec.platforms.length === 1 ? spec.platforms[0] : spec.platforms.includes(platformChoice ?? '') ? platformChoice! : spec.platforms[0]);
  const folded = new Set<string>(readList(foldedGroups)), fold=(title:string)=>{const next=new Set(folded);if(!next.delete(title))next.add(title);setFoldedGroups(JSON.stringify([...next]));};
  const {needs,warnings}=testNeeds(spec,platform,part,selectedApp,state.exe), history=state.history.filter(r=>r.check === spec.id);
  // What the test needs installed or built holds Play until it is ready; the test's window never installs, rebuilds, updates
  // or asks for a license.
  const usesApp=!camera.includes(spec.id) && spec.id!=='installed-package', selection={check:spec.id,platform,part,...(usesApp?{app}:{})}, prerequisites=usePrerequisites(selection,!!run), unmet=prerequisites.list?.items.find(item=>item.state!=='ready');
  // A test, platform and app that need nothing show no Prerequisites block. Its rows draw together once the panel's are
  // known, remembered or named, so none moves when the others arrive. A step over Wi-Fi alone ends on the panel's Wi-Fi row,
  // where the cable row ends the others.
  const lastRow=wifiOnly(spec.id,part) ? prerequisites.list?.items.find(item=>item.id==='quest-wifi') : undefined;
  const prerequisiteBlock=needs.length>0 || !!prerequisites.list?.items.length, needsQuest=needs.some(need=>need.live==='headset');
  // Play starts on the Quest as it does in Apps: not while none answers, and before its first read; Play wakes an asleep one.
  const questBlock=needsQuest && !run ? (quest ? quest.blocker : 'Looking for a Quest…') : null;
  // Folded, the heading counts the rows and names the one state to act on that is not an install. It shows a count only once
  // every row is read: until then the last count for this selection, or Refreshing when there is none, so it changes once.
  const settled=prerequisites.fresh && (!needsQuest || (!!quest && quest.label!=='Refreshing'));
  const summary=prerequisiteSummary([...(prerequisites.list?.items ?? []).map((item):SummaryRow=>({kind:'item',item,installing:prerequisites.list?.installing===item.id})),
    ...needs.map((need):SummaryRow=>need.live==='headset' ? {kind:'quest',badge:quest ? {text:quest.label,tone:quest.tone} : {text:'Refreshing',tone:'neutral'}} : {kind:'free',busy:state.busy && !run})]);
  const pills:SummaryPill[]=settled ? summary : keptSummary(prerequisites.key) ?? [{text:'Refreshing',tone:'neutral'}];
  useEffect(()=>{if(settled)keepSummary(prerequisites.key,summary);},[settled,prerequisites.key,JSON.stringify(summary)]);
  // A remembered Ready never starts a test: Play waits for this selection's own read.
  const checking=!run && !prerequisites.fresh;
  const held=prerequisites.list?.installing ? 'Wait for the install to finish' : checking ? 'Checking prerequisites' : !unmet ? undefined
    : unmet.state==='missing' && unmet.fix ? `${unmet.fix==='rebuild' ? 'Rebuild' : 'Update'} ${unmet.label} first`
    : unmet.state==='missing' && unmet.installable ? `${unmet.update ? 'Update' : unmet.verb ? VERB_HELD[unmet.verb] : 'Install'} ${unmet.label} first` : `${unmet.label}: ${unmet.detail ?? 'not ready'}`;
  // Each step shows the newest result that reached it on the platform and app chosen in Run, selected or not.
  const labels = stepLabels(spec, history.filter(r=>r.platform===platform && r.app===app), run?.status==='Running' && run.check===spec.id ? run : null);
  // Stop closes the window at once; a run that ended by itself leaves its result, whichever way it ended.
  const finished=!run && lastRun!==closedRun ? state.history.find(r=>r.id===lastRun && r.outcome!=='stopped' && r.outcome!=='running') : undefined;
  const running=run?.status==='Running', showing=mode==='test' || !!run, stateLabel=running?testStatus(run!).label:state.busy?'Busy':warnings.includes('Choose a workspace app.')?'Choose app':warnings.length || (held && !checking) || questBlock || linkError?'Not ready':checking?'Refreshing':'Ready';
  // Reads can finish out of order: one shows unless a read started after it already shows. Showing only the latest read
  // started would keep the page at an old step for as long as panel events start reads faster than one finishes, as a
  // Quest app's input report does each second.
  // The panel's clock minus this page's, so a wait counts down to the panel's own deadline; a few ms of jitter is kept out.
  const [clock,setClock]=useState(()=>initial.now===undefined?0:initial.now-Date.now());
  const refresh=async()=>{const v=++revision.current;asked.current=Date.now();const next=await testApi<TestState>();if(v>shown.current){shown.current=v;setState(next);setLinkError('');if(next.now!==undefined){const offset=next.now-Date.now();setClock(c=>Math.abs(c-offset)>250?offset:c);}}};
  useEffect(()=>{
    let disposed=false;
    const sync=()=>{void refresh().catch(e=>{if(!disposed)setLinkError(e.message);});};
    window.addEventListener('debug-test-changed',sync);window.addEventListener('focus',sync);sync();
    return ()=>{disposed=true;shown.current=++revision.current;window.removeEventListener('debug-test-changed',sync);window.removeEventListener('focus',sync);};
  },[]);
  // A running test is read at least once a second even without events, so one the page never received leaves it behind
  // for no longer than that.
  useEffect(()=>{if(!running)return;const timer=setInterval(()=>{if(Date.now()-asked.current>=1000)void refresh().catch(e=>setLinkError(e.message));},250);return ()=>clearInterval(timer);},[running]);
  useEffect(()=>{if(run)setLastRun(run.id);},[run?.id]);
  useEffect(()=>{if(run){setMode('test');choose(run.check);setApp(run.app);setPart(run.part);consoleDrawer()?.hide();}},[run?.id]);
  useEffect(()=>{sessionStorage.setItem('debug.tests.case',id);},[id]);
  useEffect(()=>{
    const restored=(event:PageTransitionEvent)=>{if(event.persisted)markReturn(value=>value+1);};
    window.addEventListener('pageshow',restored);
    return ()=>window.removeEventListener('pageshow',restored);
  },[]);
  // Before any child's effect: the test dialog opens, measures and takes focus in its own, which a hidden host would defeat.
  useLayoutEffect(()=>{host.hidden=!showing;overlay.hidden=showing;controls.hidden=showing;},[showing]);
  useLayoutEffect(()=>{revealCase.current=showing;},[showing,returnCount]);
  useLayoutEffect(()=>{
    if (!revealCase.current) return;
    if (search!==null) { setSearch(null); return; }
    const section = group(spec);
    if (folded.has(section)) { setFoldedGroups(JSON.stringify([...folded].filter(name=>name!==section))); return; }
    revealCase.current=false;
    const list=caseList.current, item=list?.querySelector('[aria-current="true"]');
    if (!list || !item) return;
    const row=item.getBoundingClientRect(), box=list.getBoundingClientRect();
    const heading=item.closest('section')?.querySelector('h2')?.getBoundingClientRect();
    // The pinned group heading covers the top of the scrollport.
    const top=box.top+(heading?.height ?? 0), bottom=box.top+list.clientHeight;
    const delta=row.top<top ? row.top-top : row.bottom>bottom ? row.bottom-bottom : 0;
    if (delta) list.scrollBy({top:delta,behavior:'instant'});
  });
  useEffect(()=>{if(badge.current)setRunStatus(badge.current,stateLabel);},[stateLabel,showing]);
  useEffect(()=>{
    const control=runControl.current;
    if(!control)return;
    // A running test owns the header (design-system.css hides the app's own run header then), so this control carries
    // the shared capture slot and the identity of the app the test started, which capture contributions act on.
    document.body.dataset.testRun=running?'active':'';
    // A terminal word such as Stopping makes the capture slot retire this control's target (panel-extensions.js); following
    // that change back would start the slot again, which retires it again, without end.
    const follow=(event?:Event)=>{if(event?.target===control)return;const target=runControlTarget(document.querySelector<RunControlHost>('[data-app-run-header]'));setRunControlTarget(control,running?target.id:null,running && target.active);};
    follow();document.addEventListener('ds-run-target-changed',follow);document.dispatchEvent(new CustomEvent('ds-run-control-mounted'));
    return ()=>{document.removeEventListener('ds-run-target-changed',follow);document.body.dataset.testRun='';};
  },[showing,running]);
  useEffect(()=>{if(search!==null)searchBar.current?.querySelector('input')?.focus();},[search===null]);
  // `moved`: the press acts on the run as the page shows it, and the panel refuses it (409) once the run has moved on; the
  // page then shows the run as it is now instead of a message about the old one.
  const action=async(fn:()=>Promise<unknown>,moved=false)=>{if(locked.current)return;locked.current=true;setPending(true);try{await fn().catch((e:Error&{status?:number})=>{if(!moved || e.status!==409)throw e;});await refresh();}catch(e){notify((e as Error).message);}finally{locked.current=false;setPending(false);}};
  const stop=()=>void action(()=>testApi('/stop',{run:run?.id}),true);
  // Next ends the wait or measurement the step is in; a question is answered in the test dialog instead.
  const next=()=>void action(()=>testApi('/next',{run:run?.id}),true);
  const play=()=>void action(async()=>{const active=await testApi<CheckRun>('/start',{check:spec.id,part,platform,app:camera.includes(spec.id)||spec.id==='installed-package'?'':app,exe:state.exe?.id});consoleDrawer()?.hide();shown.current=++revision.current;setState(s=>({...s,active}));});
  const query=(search??'').trim().toLowerCase(), filtered=state.catalog.filter(c=>[c.title,c.id,...c.platforms,...c.parts.map(p=>p.name)].join(' ').toLowerCase().includes(query));
  const pick=(c:CheckItem)=>{choose(c.id);setPart('all');setTab('steps');};
  return <>{createPortal(<Select compact name="debug-mode" value={showing?'test':'overlay'} options={['overlay','test']} labels={{overlay:'Overlay',test:'Tests'}} disabled={!!run || pending} buttonAttributes={{'aria-label':'Debug workspace'}} onChange={v=>{setMode(v);sessionStorage.setItem('debug.mode',v);}} />,document.getElementById('debug-mode')!)}
    {showing && createPortal(<TestRunControl running={running} pending={pending} start={{disabled:state.busy || !!warnings.length || !!held || !!questBlock || !!linkError,tooltip:warnings[0] ?? held ?? questBlock ?? 'Start'}} canAdvance={!!run?.canAdvance && !run.prompt} state={stateLabel} onStart={play} onStop={stop} onNext={next} controlRef={runControl} badgeRef={badge} />,document.getElementById('test-run-controls')!)}
    {showing && <>
      <Sidebar as="nav" aria-label="Case catalog" ref={searchBar}>{search!==null ? <SearchBar label="Search cases" value={search} onSearch={setSearch} onClose={()=>setSearch(null)} /> : <Tabs label="Case inventory" className="nav-tabs ds-tabs-compact" selected="catalog" tabs={[{key:'catalog',label:'Cases',count:state.catalog.length}]}><IconButton icon="search" label="Search cases" onClick={()=>setSearch('')} /></Tabs>}
      <SidebarList compact ref={caseList}>{groups.map(title=>{const rows=filtered.filter(c=>group(c)===title).sort((a,b)=>a.id==='inputs'?-1:b.id==='inputs'?1:a.number-b.number);return rows.length ? <SidebarSection key={title} heading={title} fold={{collapsed:!query && folded.has(title),onToggle:()=>fold(title),bodyId:`test-group-${title.toLowerCase()}`}}>{rows.map(c=><SidebarItem key={c.id} className={c.id===spec.id?'selected':''} aria-current={c.id===spec.id} onClick={()=>pick(c)}><Flex as="span" wrap={false} justify="between"><Flex as="span" direction="column" gap={0}><span>{c.title}</span><code className="muted">{c.id}</code></Flex><small className="muted" aria-label={`${c.parts.length} steps`}>{c.parts.length}</small></Flex></SidebarItem>)}</SidebarSection>:null;})}{!filtered.length && <EmptyState>No matching cases.</EmptyState>}</SidebarList></Sidebar>
      <Stack className="ds-card-stack"><Card><CardHeading><h2>Run</h2></CardHeading><Stack><Field as="div" label="Platform"><Segmented label="Platform" className="platform-options" locked={spec.platforms.length===1 || !!run}>{Object.entries(targets).map(([v,label])=><SegmentedButton key={v} selected={platform===v} disabled={spec.platforms.length===1 || !!run || !spec.platforms.includes(v)} onClick={()=>setPlatformChoice(v)}>{label}</SegmentedButton>)}</Segmented></Field>
      {!camera.includes(spec.id) && spec.id!=='installed-package' && <Grid><SelectField name="test-app" label="App" value={selectedApp?.id ?? ''} options={projects.map(p=>p.id)} labels={Object.fromEntries(projects.map(p=>[p.id,p.manifest?.name ?? p.id]))} icons={Object.fromEntries(projects.map(p=>[p.id,appIconSrc(p)]))} iconFallback={APP_ICON_FALLBACK} placeholder="Choose an app" searchable onChange={setApp} /></Grid>}
      {spec.id==='installed-package' && <Grid><SelectField name="installed-test-app" label="Installed Windows app" value={state.exe?.id ?? ''} placeholder="Choose an .exe" options={[...(state.exe?[state.exe.id]:[]),'pick']} labels={{...(state.exe?{[state.exe.id]:state.exe.name}:{}),pick:'Browse for an .exe…'}} disabled={pending} onChange={v=>{if(v==='pick')void action(()=>testApi('/pick',{}));}} /></Grid>}
      {warnings.map(text=><Notice key={text} message={text}/>)}</Stack></Card>
      {needsQuest && <QuestReader onChange={setQuest}/>}
      {prerequisiteBlock && <Card className="ds-card-fold" collapsible collapsed={prerequisitesFolded} aria-labelledby="test-prerequisites-title"><CardHeading><h2 id="test-prerequisites-title">Prerequisites</h2>
        {prerequisitesFolded && pills.length>0 && <Flex as="span" className="ds-card-heading-summary" wrap={false} style={{gap:'var(--ds-space-chip)'}} data-prerequisite-summary="">{pills.map(pill=><Badge key={pill.text} tone={pill.tone}>{pill.text}</Badge>)}</Flex>}
        <CollapseButton name="test-prerequisites" controls="test-prerequisites-body" collapsed={prerequisitesFolded} onToggle={()=>setPrerequisitesFolded(!prerequisitesFolded)} label="prerequisites" /></CardHeading>
        <ul id="test-prerequisites-body" hidden={prerequisitesFolded} className="ds-setup-checks ds-setup-even" aria-label="Before Play">{prerequisites.list && <PrerequisiteRows list={{...prerequisites.list,items:prerequisites.list.items.filter(item=>item!==lastRow)}} selection={selection} locked={pending || state.busy || !!run} warn={notify} done={()=>void prerequisites.read(true)} />}{prerequisites.list && needs.map(need=><li className="ds-setup-step" key={need.text}><span className="ds-setup-label">{need.text}</span>{need.live==='headset'?<HeadsetNeed/>:<Badge tone={freeBadge(state.busy && !run).tone}>{freeBadge(state.busy && !run).text}</Badge>}</li>)}{prerequisites.list && lastRow && <PrerequisiteRows list={{...prerequisites.list,items:[lastRow]}} selection={selection} locked={pending || state.busy || !!run} warn={notify} done={()=>void prerequisites.read(true)} />}</ul>
      </Card>}
      <Card><Stack><Tabs label="Test results" selected={tab} onSelect={setTab} tabs={[{key:'steps',label:'Tests',count:spec.parts.length,panelId:'test-results'},{key:'history',label:'Results',count:history.length,panelId:'test-results'}]} actions={<Popover icon="more-vertical" label="Actions">{close=><><MenuItem onClick={()=>{close();consoleDrawer()?.show('log');}}>Open Logs</MenuItem><MenuItem disabled={!history.some(r=>r.files.length)} onClick={()=>{close();setPathMenu(true);}}>Copy local path</MenuItem><MenuItem tone="danger" data-act="delete-all-results" disabled={!history.length || running} onClick={()=>{close();setDeleteAll(true);}}>Delete all results</MenuItem></>}</Popover>} />
      <div id="test-results" role="tabpanel">{tab==='history'?<TestHistory runs={history} spec={spec} appName={v=>projects.find(p=>p.id===v)?.manifest?.name ?? v} targets={targets} remove={run=>void action(()=>testApi('/delete',{run}))} warn={notify}/>:<ul className="ds-choice-list ds-setup-checks ds-setup-even ds-setup-choices" aria-label="Test steps">{[...(spec.parts.length>1?[{id:'all',name:'All steps',seconds:undefined}]:[]),...spec.parts].map(p=><li className="ds-setup-step" key={p.id}><button type="button" aria-label={p.name} aria-pressed={p.id===part || spec.parts.length===1} onClick={()=>setPart(p.id)}><Flex as="span" gap={8}>{p.id==='all'?<Icon name="layers"/>:<span className="muted mono">{String(spec.parts.indexOf(p)+1).padStart(2,'0')}</span>}<span>{p.name}</span><Spacer/>{labels.has(p.id) && <Badge tone={labels.get(p.id)!.tone}>{labels.get(p.id)!.word}</Badge>}</Flex></button></li>)}</ul>}</div></Stack></Card>
      {(linkError || state.error) && <EmptyState error role="alert">{linkError || state.error}</EmptyState>}</Stack>
    </>}
    {running && <RunModal run={run} spec={spec} pending={pending} clock={clock} answer={answer=>void action(()=>testApi('/answer',{run:run.id,prompt:run.prompt?.id,answer}),true)} />}
    {finished && <RunModal run={finished} spec={state.catalog.find(c=>c.id===finished.check) ?? spec} pending={false} answer={()=>{}} result={{outcome:finished.outcome as RunResult['outcome'],close:()=>setClosedRun(finished.id)}} />}
    {deleteAll && <ConfirmDeleteAll count={history.length} test={spec.title} close={()=>setDeleteAll(false)} confirm={()=>{setDeleteAll(false);void action(async()=>{const {failed}=await testApi<{failed:{run:string;reason:string}[]}>('/delete-all',{check:spec.id});if(failed.length)notify(`${failed.length} ${failed.length===1?'result':'results'} could not be deleted and stay listed: ${failed.map(f=>f.reason).join('; ')}`);});}}/>}
    {pathMenu && <PathDialog runs={history} close={()=>setPathMenu(false)}/>}
  </>;
}
const readProjects=()=>fetch('/api/projects').then(async response=>{if(!response.ok)throw new Error('Cannot read workspace apps.');return (await response.json()).projects as Project[];});
let earlyProjects:Promise<Project[]>|null=null;
/** Starts the reads the tests draw from, the apps and the last shown test's Prerequisites, while the Debug page loads. */
export function prefetchTests() { prefetchPrerequisites(); earlyProjects=readProjects(); earlyProjects.catch(()=>{}); }
export async function mountTests(host: HTMLElement, overlay: HTMLElement, controls: HTMLElement, notify: Props['notify']) {
  const projected=earlyProjects ?? readProjects(); earlyProjects=null;
  const [initial,projects]=await Promise.all([testApi<TestState>(),projected]);
  // Drawn before this resolves: the Debug page reveals its content (page-loading.js) right after, and must not show it half drawn.
  const root=createRoot(host);flushSync(()=>root.render(<Workspace host={host} initial={initial} projects={projects.filter(p=>p.manifest?.kind==='app' && !testCopy(p.id))} overlay={overlay} controls={controls} notify={notify}/>));return ()=>root.unmount();
}
