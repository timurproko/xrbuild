import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { Badge, Button, Card, Field, Flex, Grid, Icon, IconButton, Input, Section, Segmented, SegmentedButton, Select, SelectField, Sidebar, Spacer, Stack, Tabs } from '../../design-system/components/index.ts';
import { DialogHeader, DialogCornerActions, EmptyState, MenuItem, Popover } from '../../design-system/composites/index.ts';
import { SearchBar } from '../../design-system/composites/search-field.tsx';
import { SidebarItem, SidebarList, SidebarSection } from '../../design-system/composites/sidebar-list.tsx';
import { setRunStatus } from '../../design-system/design-system.js';
import type { CheckItem, CheckRun, TestState } from '../../shared/models/debug-tests.ts';
import { PathDialog, testApi, TestHistory } from './test-files.tsx';

type Project = { id: string; manifest?: { kind?: string; name?: string; scripts?: {dev?:string}; appSettings?: {id:string;type:string}[] } };
type Props = { initial: TestState; projects: Project[]; overlay: HTMLElement; controls: HTMLElement; notify(text: string): void };
const targets: Record<string,string> = {desktop:'Desktop',browser:'Browser',headset:'Headset'};
const groups = ['Headset','Desktop','Cross-platform'];
const group = (c: CheckItem) => c.platforms.length > 1 ? groups[2] : targets[c.platforms[0]];
const camera = ['turn','tune','record'];
const consoleDrawer = () => (document as Document & { xrbConsole?: { show(tab:string):void; hide():void } }).xrbConsole;
function preparation(spec: CheckItem, platform: string, app: Project|undefined, exe: TestState['exe']) {
  const warnings: string[] = [], steps: string[] = [];
  if (!spec.platforms.includes(platform)) warnings.push(`Choose ${spec.platforms.map(p=>targets[p]).join(', ')} to run this test.`);
  if (spec.id === 'installed-package') { if (!exe) warnings.push('Choose an installed Windows executable.'); }
  else if (camera.includes(spec.id)) steps.push('Check the camera benchmark and prepare a compatible recording.');
  else {
    if (!app) warnings.push('Choose a workspace app.');
    if (spec.id === 'headset-package') {
      if (app && app.id !== 'bundled:ui-kit') warnings.push('Select UI Kit for the embedded package check.');
      steps.push('Verify authorized USB and test package ownership.','Prepare a disposable UI Kit copy and build the APK.','Transfer, install and verify the package on the headset.');
    } else if (platform === 'headset' && spec.platforms.includes('headset')) {
      if (app && !app.manifest?.scripts?.dev) warnings.push('Choose an app with a Dev server script.');
      steps.push('Prepare a disposable Dev server copy.','Verify the headset connection before launch.');
      if (spec.id === 'handlook') steps.push('Use the named Hands preset for each selected appearance. A missing preset stops that comparison.');
    } else if (spec.id === 'scene' && app && !app.manifest?.appSettings?.some(v=>v.id==='sceneDetail' && v.type==='enum')) warnings.push('Select an app with the Scene detail setting.');
  }
  return {steps,warnings};
}
function RunModal({ run, spec, pending, stop, answer }: { run: CheckRun; spec: CheckItem; pending:boolean; stop():void; answer(text:string):void }) {
  const [custom, setCustom] = useState(false), [text, setText] = useState('');
  useEffect(()=>{setCustom(false);setText('');},[run.prompt?.id]);
  const parts = run.part === 'all' ? spec.parts : spec.parts.filter(p=>p.id === run.part), pos = parts.findIndex(p=>p.id === run.current);
  const prep = pos < 0 ? run.preparation : undefined, blocked = !!run.prompt?.recovery;
  return <dialog className="ds-dialog ds-dialog-small" aria-labelledby="test-run-title" onCancel={e=>e.preventDefault()} ref={d=>{if(d && !d.open)d.showModal();}}>
    <div className="ds-dialog-frame"><DialogHeader close={null}>
      <h3 id="test-run-title"><span className="ds-help">{spec.title}</span><strong className="ds-dialog-title">{pos < 0 ? 'Prepare test' : parts[pos].name}</strong></h3>
      <DialogCornerActions><Button size="sm" disabled={pending} onClick={stop}>Stop test</Button></DialogCornerActions>
    </DialogHeader>
      <Flex gap={8} align="center"><Badge tone={blocked?"warn":"run"}>{blocked ? "Not ready" : prep ? "Preparing" : "Running"}</Badge><span className="muted">{pos < 0 ? (run.part === 'all' ? 'All steps' : parts[0].name) : `Step ${pos+1} of ${parts.length}`}</span></Flex>
      {prep && <div><span className="ds-help">Preparation · {prep.current+1} of {prep.steps.length}</span><strong>{prep.steps[prep.current]}</strong></div>}
      <p className="ds-dialog-instruction" role="status">{run.instruction}</p>
      {prep && <><ol className="ds-setup-checks" aria-label="Preparation progress">{prep.steps.map((name,i)=><li className="ds-setup-step" key={name} aria-current={i===prep.current?'step':undefined}><span>{i+1}. {name}</span>{i<prep.current?<Badge>Done</Badge>:i===prep.current?<Badge tone={blocked?'warn':'run'}>{blocked?'Not ready':'Running'}</Badge>:null}</li>)}</ol>{blocked && <p>The selected part has not started.</p>}</>}
      {run.prompt && <Stack><Flex gap={8}>{run.prompt.choices.map(option=><Button size="lg" key={option} disabled={pending} onClick={()=>answer(option)}>{option}</Button>)}
      {!run.prompt.recovery && <Button size="lg" disabled={pending} onClick={()=>setCustom(true)}>Other</Button>}</Flex>
      {custom && <form onSubmit={e=>{e.preventDefault();if(text.trim())answer(text.trim());}}><Flex gap={8}><Input aria-label="Other observation" autoFocus value={text} maxLength={40} onChange={e=>setText(e.target.value)} /><Button type="submit" disabled={pending || !text.trim()}>Record</Button></Flex></form>}</Stack>}
    </div></dialog>;
}
function Workspace({initial,projects,overlay,controls,notify}:Props) {
  const [state,setState]=useState(initial), [mode,setMode]=useState(initial.active?'test':(location.hash === '#test' ? 'test' : sessionStorage.getItem('debug.mode') || 'overlay'));
  const [id,choose]=useState(initial.active?.check ?? 'inputs'),[part,setPart]=useState(initial.active?.part ?? 'all'),[platform,setPlatform]=useState(initial.active?.platform ?? 'headset'),[explicit,setExplicit]=useState(false);
  const [app,setApp]=useState(initial.active?.app ?? localStorage.getItem('panel.selected') ?? ''), [search,setSearch]=useState<string|null>(null),[tab,setTab]=useState('steps'),[pathMenu,setPathMenu]=useState(false),[pending,setPending]=useState(false),[linkError,setLinkError]=useState('');
  const revision=useRef(0), locked=useRef(false), searchBar=useRef<HTMLDivElement>(null), badge=useRef<HTMLSpanElement>(null);
  const run = state.active, spec = state.catalog.find(c=>c.id === (run?.check ?? id)) ?? state.catalog[0], selectedApp=projects.find(p=>p.id===app);
  const {steps,warnings}=preparation(spec,platform,selectedApp,state.exe), history=state.history.filter(r=>r.check === spec.id);
  const recent = history.find(r=>r.part===part && r.platform===platform && r.app===app);
  const running=run?.status==='Running', showing=mode==='test' || !!run, stateLabel=running?'Running':state.busy?'Busy':warnings.includes('Choose a workspace app.')?'Choose app':warnings.length || linkError?'Not ready':recent?'Done':'Ready';
  const refresh=async()=>{const v=++revision.current;const next=await testApi<TestState>();if(v===revision.current){setState(next);setLinkError('');}};
  useEffect(()=>{
    let disposed=false;
    const sync=()=>{void refresh().catch(e=>{if(!disposed)setLinkError(e.message);});};
    window.addEventListener('debug-test-changed',sync);window.addEventListener('focus',sync);sync();
    return ()=>{disposed=true;revision.current++;window.removeEventListener('debug-test-changed',sync);window.removeEventListener('focus',sync);};
  },[]);
  useEffect(()=>{if(run){setMode('test');choose(run.check);setPlatform(run.platform);setApp(run.app);setPart(run.part);consoleDrawer()?.hide();}},[run?.id]);
  useEffect(()=>{overlay.hidden=showing;controls.hidden=showing;},[showing]);
  useEffect(()=>{if(badge.current)setRunStatus(badge.current,stateLabel);},[stateLabel,showing]);
  useEffect(()=>{if(search!==null)searchBar.current?.querySelector('input')?.focus();},[search===null]);
  const action=async(fn:()=>Promise<unknown>)=>{if(locked.current)return;locked.current=true;setPending(true);try{await fn();await refresh();}catch(e){notify((e as Error).message);}finally{locked.current=false;setPending(false);}};
  const stop=()=>void action(()=>testApi('/stop',{run:run?.id}));
  const play=()=>void action(async()=>{const active=await testApi<CheckRun>('/start',{check:spec.id,part,platform,app:camera.includes(id)||id==='installed-package'?'':app,exe:state.exe?.id});consoleDrawer()?.hide();revision.current++;setState(s=>({...s,active}));});
  const query=(search??'').trim().toLowerCase(), filtered=state.catalog.filter(c=>[c.title,c.id,...c.platforms,...c.parts.map(p=>p.name)].join(' ').toLowerCase().includes(query));
  const pick=(c:CheckItem)=>{choose(c.id);setPart('all');setTab('steps');if(!explicit)setPlatform(c.platforms[0]);};
  return <>{createPortal(<Select name="debug-mode" value={showing?'test':'overlay'} options={['test','overlay']} labels={{test:'Test',overlay:'Overlay'}} disabled={!!run || pending} buttonAttributes={{'aria-label':'Debug workspace'}} onChange={v=>{setMode(v);sessionStorage.setItem('debug.mode',v);}} />,document.getElementById('debug-mode')!)}
    {showing && createPortal(<div className="ds-run-control"><button type="button" className="ds-run-button" aria-label={running?'Stop test':'Play selection'} title={running?'Stop test':`Start ${spec.title}: ${spec.parts.find(p=>p.id===part)?.name ?? 'All steps'}`} disabled={pending || !running && (state.busy || !!warnings.length || !!linkError)} onClick={running?stop:play}><Icon name={running?'stop':'play'} /></button><span ref={badge} className="ds-run-status" role="status"><span className="ds-run-status-text">{stateLabel}</span></span></div>,document.getElementById('test-run-controls')!)}
    {showing && <div className="ds-workspace-layout ds-workspace-grid ds-workspace-grid--sidebar">
      <Sidebar as="nav" aria-label="Test catalog" ref={searchBar}>{search!==null ? <SearchBar label="Search tests" value={search} onSearch={setSearch} onClose={()=>setSearch(null)} /> : <Tabs label="Test inventory" className="ds-tabs-compact" selected="catalog" tabs={[{key:'catalog',label:'Tests',count:state.catalog.length}]}><Spacer/><IconButton icon="search" label="Search tests" onClick={()=>setSearch('')} /></Tabs>}
      <SidebarList compact>{groups.map(title=>{const rows=filtered.filter(c=>group(c)===title).sort((a,b)=>a.id==='inputs'?-1:b.id==='inputs'?1:a.number-b.number);return rows.length ? <SidebarSection key={title} heading={title}>{rows.map(c=><SidebarItem key={c.id} className={c.id===spec.id?'selected':''} aria-current={c.id===spec.id} onClick={()=>pick(c)}><Flex as="span" wrap={false} justify="between"><Flex as="span" direction="column" gap={0}><span>{c.title}</span><code className="muted">{c.id}</code></Flex><small className="muted" aria-label={`${c.parts.length} steps`}>{c.parts.length}</small></Flex></SidebarItem>)}</SidebarSection>:null;})}{!filtered.length && <EmptyState>No matching tests.</EmptyState>}</SidebarList></Sidebar>
      <Stack className="ds-card-stack"><Card><Stack><Field as="div" label="Platform"><Segmented label="Platform" className="platform-options">{Object.entries(targets).map(([v,label])=><SegmentedButton key={v} selected={platform===v} onClick={()=>{setExplicit(true);setPlatform(v);}}>{label}</SegmentedButton>)}</Segmented></Field>
      {!camera.includes(id) && id!=='installed-package' && <Grid><SelectField name="test-app" label="App" value={selectedApp?.id ?? ''} options={projects.map(p=>p.id)} labels={Object.fromEntries(projects.map(p=>[p.id,p.manifest?.name ?? p.id]))} placeholder="Choose an app" searchable onChange={setApp} /></Grid>}</Stack></Card>
      {(warnings.length>0 || steps.length>0 || id==='installed-package') && <Card><Section title="Prerequisites">
        {id==='installed-package' && <Grid><SelectField name="installed-test-app" label="Installed Windows app" hint="Play verifies the installed .exe, not the workspace copy." value={state.exe?.id ?? ''} placeholder="Choose an .exe" options={[...(state.exe?[state.exe.id]:[]),'pick']} labels={{...(state.exe?{[state.exe.id]:state.exe.name}:{}),pick:'Browse for an .exe…'}} disabled={pending} onChange={v=>{if(v==='pick')void action(()=>testApi('/pick',{}));}} /></Grid>}
        {!!(warnings.length || steps.length) && <ul className="ds-setup-checks">{[...warnings,...steps].map(text=><li className="ds-setup-step" key={text}><span className={warnings.includes(text)?'field-error':'ds-setup-label'}>{text}</span></li>)}</ul>}
      </Section></Card>}
      <Card><Stack><Tabs label="Test results" selected={tab} onSelect={setTab} tabs={[{key:'steps',label:'Test steps',count:spec.parts.length,panelId:'test-results'},{key:'history',label:'History',count:history.length,panelId:'test-results'}]}><Spacer/><Popover icon="more-vertical" label="Actions">{close=><><MenuItem onClick={()=>{close();consoleDrawer()?.show('log');}}>Open Logs</MenuItem><MenuItem disabled={!history.some(r=>r.files.length)} onClick={()=>{close();setPathMenu(true);}}>Copy local path</MenuItem></>}</Popover></Tabs>
      <div id="test-results" role="tabpanel">{tab==='history'?<TestHistory runs={history} spec={spec} appName={v=>projects.find(p=>p.id===v)?.manifest?.name ?? v} targets={targets} warn={notify}/>:<div className="ds-choice-list">{[...(spec.parts.length>1?[{id:'all',name:'All steps',seconds:undefined}]:[]),...spec.parts].map(p=><button type="button" key={p.id} aria-label={p.name} aria-pressed={p.id===part || spec.parts.length===1} onClick={()=>setPart(p.id)}><Flex as="span" gap={8}>{p.id==='all'?<Icon name="layers"/>:<span className="muted mono">{String(spec.parts.indexOf(p)+1).padStart(2,'0')}</span>}<span>{p.name}</span><Spacer/>{(run?.completed ?? recent?.completed)?.includes(p.id) ? <Badge tone="neutral">Done</Badge> : running && run.current===p.id ? <Badge tone="run">Running</Badge>:<small className="muted">{p.id==='all'?`${spec.parts.length} parts`:p.seconds?`${p.seconds} s`:''}</small>}</Flex></button>)}</div>}</div></Stack></Card>
      {(linkError || state.error) && <EmptyState error role="alert">{linkError || state.error}</EmptyState>}</Stack>
    </div>}
    {running && <RunModal run={run} spec={spec} pending={pending} stop={stop} answer={answer=>void action(()=>testApi('/answer',{run:run.id,prompt:run.prompt?.id,answer}))} />}
    {pathMenu && <PathDialog runs={history} close={()=>setPathMenu(false)}/>}
  </>;
}
export async function mountTests(host: HTMLElement, overlay: HTMLElement, controls: HTMLElement, notify: Props['notify']) {
  const [initial,projects]=await Promise.all([testApi<TestState>(),fetch('/api/projects').then(async response=>{if(!response.ok)throw new Error('Cannot read workspace apps.');return (await response.json()).projects as Project[];})]);
  const root=createRoot(host);root.render(<Workspace initial={initial} projects={projects.filter(p=>p.manifest?.kind==='app')} overlay={overlay} controls={controls} notify={notify}/>);return ()=>root.unmount();
}
