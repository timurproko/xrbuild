import type { DragEvent, MouseEvent } from 'react';
import { useStore } from './store.ts';
import { panelStore } from './panel-store.ts';
import { SidebarNameEditor, type SidebarNameEdit } from './sidebar-name-editor.tsx';

type Publication = { tone: string; label: string; activity?: string; tooltip?: string };
type Pill = { kind: 'error' } | { kind: 'archived' } | { kind: 'running'; phase: string };
type ProjectRow = { id: string; kind: string; selected: boolean; draggable: boolean; icon: string; name: string; meta: string; pill: Pill | null; publication: Publication | null; nameEdit?: SidebarNameEdit };
type Section = { name: string; index: number; rows: ProjectRow[]; nameEdit?: SidebarNameEdit };
export type Body = { kind: 'empty'; text: string } | { kind: 'rows'; rows: ProjectRow[] } | { kind: 'sections'; sections: Section[]; unregistered: string[] };
export type ProjectActions = { onSelect: (id: string) => void; onMenu: (id: string, event: MouseEvent<HTMLButtonElement>) => void; onDragStart: (id: string, event: DragEvent<HTMLButtonElement>) => void; onDragEnd: () => void; onCreateManifest: (id: string) => void; onSectionRename: (index: number, event: MouseEvent<HTMLHeadingElement>) => void; onSectionMenu: (index: number, event: MouseEvent<HTMLHeadingElement>) => void; onSectionDragOver: (event: DragEvent<HTMLElement>) => void; onSectionDragLeave: (event: DragEvent<HTMLElement>) => void; onSectionDrop: (event: DragEvent<HTMLElement>) => void };

function Empty({ text }: { text: string }) {
  return <div className="empty-note xrb-sidebar-list-empty ">{text}</div>;
}

function Project({ row, actions }: { row: ProjectRow; actions: ProjectActions }) {
  const { pill, publication } = row;
  const { model: marks } = useStore(panelStore.dragMarks);
  const mark = `${marks?.dragging === row.id ? ' dragging' : ''}${marks?.row?.id === row.id ? ` drop-${marks.row.position}` : ''}`;
  return <button type="button" className={`xrb-sidebar-list-item xrb-focus-inset xrb-sidebar-list-item--details proj ${row.kind} ${row.selected ? 'selected' : ''}${mark}`} data-id={row.id} aria-current={row.selected} draggable={row.draggable || undefined} onClick={() => actions.onSelect(row.id)} onContextMenu={event => actions.onMenu(row.id, event)} onDragStart={row.draggable ? event => actions.onDragStart(row.id, event) : undefined} onDragEnd={row.draggable ? actions.onDragEnd : undefined}>
    <span className="stripe" />
    <img data-icon-src={row.icon} alt="" draggable={false} />
    <div className="text"><div className="name">{row.nameEdit ? <SidebarNameEditor edit={row.nameEdit} /> : row.name}</div>{row.meta ? <div className="meta">{row.meta}</div> : null}</div>
    {pill ? <div className="pill">{pill.kind === 'error' ? <span className="state err">Error</span> : pill.kind === 'archived' ? <span className="state busy">Archived</span> : <span className={`run-dot ${pill.phase}`} title={pill.phase} aria-label={pill.phase} data-react-island="" />}</div> : null}
    {publication ? <div className="published"><span className={`state ${publication.tone} pub-mark`} data-activity={publication.activity} data-tooltip={publication.tooltip}>{publication.label}</span></div> : null}
  </button>;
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
    {problems.map((problem, index) => <div key={index} className="empty-note xrb-sidebar-list-empty errors" role="alert">{problem}</div>)}
    {body.kind === 'empty' ? <Empty text={body.text} /> : body.kind === 'rows' ? body.rows.map(row => <Project key={row.id} row={row} actions={actions} />) : <>
      {body.sections.map(section => <ProjectSection key={section.index} section={section} actions={actions} />)}
      {body.unregistered.length ? <section className="xrb-sidebar-list-section "><h2 className="xrb-sidebar-list-label "><span className="xrb-sidebar-list-label-text ">Without manifest</span></h2><div className="xrb-sidebar-list-items">{body.unregistered.map(id => <div className="unregistered row" key={id}>{id}<span className="spacer" /><button className="small" data-create={id} onClick={() => actions.onCreateManifest(id)}>Create manifest</button></div>)}</div></section> : null}
    </>}
  </>;
}
