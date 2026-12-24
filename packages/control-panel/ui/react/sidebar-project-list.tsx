import type { DragEvent, MouseEvent } from 'react';
import { useStore } from './store.ts';
import { Badge, type Tone } from './design-system/index.ts';
import { panelStore } from './panel-store.ts';
import { EmptyState, NameEditor } from './composites/index.ts';
import { SidebarEmpty, SidebarItem } from './sidebar-list.tsx';

/** What the Apps sidebar hands the shared name editor: the text it replaces (its type and left edge) and what to do with the answer. */
export type SidebarNameEdit = {
  value: string;
  label: 'Project name' | 'Section name';
  anchorLeft: number;
  height?: number;
  fontSize: string;
  fontFamily: string;
  lineHeight: string;
  letterSpacing: string;
  onFinish: (save: boolean, value: string) => void;
};

function SidebarNameEditor({ edit }: { edit: SidebarNameEdit }) {
  const project = edit.label === 'Project name';
  return <NameEditor value={edit.value} label={edit.label} maxLength={project ? 100 : 60} placeholder={project ? undefined : edit.label} inputClassName={project ? 'rename' : undefined}
    type={{ fontSize: edit.fontSize, fontFamily: edit.fontFamily, lineHeight: edit.lineHeight, letterSpacing: edit.letterSpacing, fontWeight: project ? '400' : 'inherit' }}
    anchorLeft={edit.anchorLeft} rowStyle={edit.height === undefined ? undefined : { marginBlock: `${(edit.height - 28) / 2}px` }} onFinish={edit.onFinish} />;
}

type Publication = { tone: Tone; label: string; activity?: string; tooltip?: string };
type Pill = { kind: 'error' } | { kind: 'archived' } | { kind: 'running'; phase: string };
type ProjectRow = { id: string; kind: string; selected: boolean; draggable: boolean; icon: string; name: string; meta: string; pill: Pill | null; publication: Publication | null; nameEdit?: SidebarNameEdit };
type Section = { name: string; index: number; rows: ProjectRow[]; nameEdit?: SidebarNameEdit };
export type Body = { kind: 'empty'; text: string } | { kind: 'rows'; rows: ProjectRow[] } | { kind: 'sections'; sections: Section[]; unregistered: string[] };
export type ProjectActions = { onSelect: (id: string) => void; onMenu: (id: string, event: MouseEvent<HTMLButtonElement>) => void; onDragStart: (id: string, event: DragEvent<HTMLButtonElement>) => void; onDragEnd: () => void; onCreateManifest: (id: string) => void; onSectionRename: (index: number, event: MouseEvent<HTMLHeadingElement>) => void; onSectionMenu: (index: number, event: MouseEvent<HTMLHeadingElement>) => void; onSectionDragOver: (event: DragEvent<HTMLElement>) => void; onSectionDragLeave: (event: DragEvent<HTMLElement>) => void; onSectionDrop: (event: DragEvent<HTMLElement>) => void };

const Empty = ({ text }: { text: string }) => <SidebarEmpty>{text}</SidebarEmpty>;

function Project({ row, actions }: { row: ProjectRow; actions: ProjectActions }) {
  const { pill, publication } = row;
  const { model: marks } = useStore(panelStore.dragMarks);
  const mark = `${marks?.dragging === row.id ? ' dragging' : ''}${marks?.row?.id === row.id ? ` drop-${marks.row.position}` : ''}`;
  return <SidebarItem details className={`proj ${row.kind} ${row.selected ? 'selected' : ''}${mark}`} data-id={row.id} aria-current={row.selected} draggable={row.draggable || undefined} onClick={() => actions.onSelect(row.id)} onContextMenu={event => actions.onMenu(row.id, event)} onDragStart={row.draggable ? event => actions.onDragStart(row.id, event) : undefined} onDragEnd={row.draggable ? actions.onDragEnd : undefined}>
    <span className="stripe" />
    <img data-icon-src={row.icon} alt="" draggable={false} />
    <div className="text"><div className="name">{row.nameEdit ? <SidebarNameEditor edit={row.nameEdit} /> : row.name}</div>{row.meta ? <div className="meta">{row.meta}</div> : null}</div>
    {pill ? <div className="pill">{pill.kind === 'error' ? <Badge tone="err">Error</Badge> : pill.kind === 'archived' ? <Badge tone="warn">Archived</Badge> : <span className={`run-dot ${pill.phase}`} title={pill.phase} aria-label={pill.phase} data-react-island="" />}</div> : null}
    {publication ? <div className="published"><Badge tone={publication.tone} className="pub-mark" data-activity={publication.activity} data-tooltip={publication.tooltip}>{publication.label}</Badge></div> : null}
  </SidebarItem>;
}

function ProjectSection({ section, actions }: { section: Section; actions: ProjectActions }) {
  const { model: marks } = useStore(panelStore.dragMarks);
  return <section className={`xrb-sidebar-list-section sec${marks?.section === section.index ? ' drop-into' : ''}`} data-sec={section.index} onDragOver={actions.onSectionDragOver} onDragLeave={actions.onSectionDragLeave} onDrop={actions.onSectionDrop}>
    <h2 className="xrb-sidebar-list-label sec-head" data-tooltip={section.nameEdit ? undefined : 'Double-click to rename'} onDoubleClick={event => actions.onSectionRename(section.index, event)} onContextMenu={event => actions.onSectionMenu(section.index, event)}>{section.nameEdit ? <SidebarNameEditor edit={section.nameEdit} /> : <span className="xrb-sidebar-list-label-text sec-name" data-tooltip-anchor="">{section.name}</span>}</h2>
    <div className="xrb-sidebar-list-items">{section.rows.length ? section.rows.map(row => <Project key={row.id} row={row} actions={actions} />) : <Empty text="Drag projects here." />}</div>
  </section>;
}

export function SidebarProjectList({ body, problems, actions }: { body: Body; problems: string[]; actions: ProjectActions }) {
  return <>
    {problems.map((problem, index) => <EmptyState key={index} error className="xrb-sidebar-list-empty" role="alert">{problem}</EmptyState>)}
    {body.kind === 'empty' ? <Empty text={body.text} /> : body.kind === 'rows' ? body.rows.map(row => <Project key={row.id} row={row} actions={actions} />) : <>
      {body.sections.map(section => <ProjectSection key={section.index} section={section} actions={actions} />)}
      {body.unregistered.length ? <section className="xrb-sidebar-list-section "><h2 className="xrb-sidebar-list-label "><span className="xrb-sidebar-list-label-text ">Without manifest</span></h2><div className="xrb-sidebar-list-items">{body.unregistered.map(id => <div className="unregistered row" key={id}>{id}<span className="spacer" /><button className="small" data-create={id} onClick={() => actions.onCreateManifest(id)}>Create manifest</button></div>)}</div></section> : null}
    </>}
  </>;
}
