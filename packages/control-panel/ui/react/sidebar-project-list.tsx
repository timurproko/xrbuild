import { drawInto } from './draw.tsx';

type Publication = { tone: string; label: string; activity?: string; tooltip?: string };
type Pill = { kind: 'error' | 'archived' } | { kind: 'running'; phase: string };
type ProjectRow = { id: string; kind: string; selected: boolean; draggable: boolean; icon: string; name: string; meta: string; pill: Pill | null; publication: Publication | null };
type Section = { name: string; index: number; rows: ProjectRow[] };
type Body = { kind: 'empty'; text: string } | { kind: 'rows'; rows: ProjectRow[] } | { kind: 'sections'; sections: Section[]; unregistered: string[] };
let disposeList: (() => void) | null = null;

function Empty({ text }: { text: string }) {
  return <div className="empty-note xrb-sidebar-list-empty ">{text}</div>;
}

function Project({ row }: { row: ProjectRow }) {
  const { pill, publication } = row;
  return <button type="button" className={`xrb-sidebar-list-item xrb-focus-inset xrb-sidebar-list-item--details proj ${row.kind} ${row.selected ? 'selected' : ''}`} data-id={row.id} aria-current={row.selected} draggable={row.draggable || undefined}>
    <span className="stripe" />
    <img data-icon-src={row.icon} alt="" draggable={false} />
    <div className="text"><div className="name">{row.name}</div>{row.meta ? <div className="meta">{row.meta}</div> : null}</div>
    {pill ? <div className="pill">{pill.kind === 'error' ? <span className="state err">Error</span> : pill.kind === 'archived' ? <span className="state busy">Archived</span> : <span className={`run-dot ${pill.phase}`} title={pill.phase} aria-label={pill.phase} data-react-island="" />}</div> : null}
    {publication ? <div className="published"><span className={`state ${publication.tone} pub-mark`} data-activity={publication.activity} data-tooltip={publication.tooltip}>{publication.label}</span></div> : null}
  </button>;
}

function ProjectSection({ section }: { section: Section }) {
  return <section className="xrb-sidebar-list-section sec" data-sec={section.index}>
    <h2 className="xrb-sidebar-list-label sec-head" data-tooltip="Double-click to rename"><span className="xrb-sidebar-list-label-text sec-name" data-tooltip-anchor="">{section.name}</span></h2>
    <div className="xrb-sidebar-list-items">{section.rows.length ? section.rows.map(row => <Project key={row.id} row={row} />) : <Empty text="Drag projects here." />}</div>
  </section>;
}

function SidebarProjectList({ body, problems }: { body: Body; problems: string[] }) {
  return <>
    {problems.map((problem, index) => <div key={index} className="empty-note xrb-sidebar-list-empty errors" role="alert">{problem}</div>)}
    {body.kind === 'empty' ? <Empty text={body.text} /> : body.kind === 'rows' ? body.rows.map(row => <Project key={row.id} row={row} />) : <>
      {body.sections.map(section => <ProjectSection key={section.index} section={section} />)}
      {body.unregistered.length ? <section className="xrb-sidebar-list-section "><h2 className="xrb-sidebar-list-label "><span className="xrb-sidebar-list-label-text ">Without manifest</span></h2><div className="xrb-sidebar-list-items">{body.unregistered.map(id => <div className="unregistered row" key={id}>{id}<span className="spacer" /><button className="small" data-create={id}>Create manifest</button></div>)}</div></section> : null}
    </>}
  </>;
}

export function hideSidebarProjectList() {
  disposeList?.();
  disposeList = null;
}

export function showSidebarProjectList(nav: Element, body: Body, problems: string[]) {
  disposeList = drawInto(nav.querySelector('.nav-list')!, <SidebarProjectList body={body} problems={problems} />);
}
