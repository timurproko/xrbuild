import type { DragEvent, MouseEvent } from 'react';
import type { Tone } from '../../design-system/components/index.ts';

export type SidebarTabsModel = {
  empty: boolean; search: string | null; view: string; activeCount: number; archiveCount: number;
  onView: (view: 'projects' | 'archive') => void; onOpenSearch: () => void; onCloseSearch: () => void;
  onSearch: (value: string) => void; onOpenFirst: () => void;
  onDragOver: (event: DragEvent<HTMLButtonElement>) => void; onDragLeave: (event: DragEvent<HTMLButtonElement>) => void; onDrop: (event: DragEvent<HTMLButtonElement>) => void;
};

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

export type Publication = { tone: Tone; label: string; activity?: string; tooltip?: string };

export type Pill = { kind: 'error' } | { kind: 'archived' } | { kind: 'running'; phase: string };

export type ProjectRow = { id: string; kind: string; selected: boolean; draggable: boolean; icon: string; name: string; meta: string; pill: Pill | null; publication: Publication | null; nameEdit?: SidebarNameEdit };

export type Section = { name: string; index: number; rows: ProjectRow[]; nameEdit?: SidebarNameEdit };

export type Body = { kind: 'empty'; text: string } | { kind: 'rows'; rows: ProjectRow[] } | { kind: 'sections'; sections: Section[]; unregistered: string[] };

export type ProjectActions = { onSelect: (id: string) => void; onMenu: (id: string, event: MouseEvent<HTMLButtonElement>) => void; onDragStart: (id: string, event: DragEvent<HTMLButtonElement>) => void; onDragEnd: () => void; onCreateManifest: (id: string) => void; onSectionRename: (index: number, event: MouseEvent<HTMLHeadingElement>) => void; onSectionMenu: (index: number, event: MouseEvent<HTMLHeadingElement>) => void; onSectionDragOver: (event: DragEvent<HTMLElement>) => void; onSectionDragLeave: (event: DragEvent<HTMLElement>) => void; onSectionDrop: (event: DragEvent<HTMLElement>) => void };

export type SidebarModel = { tabs: SidebarTabsModel; body: Body; problems: string[]; add: 'empty-projects' | 'new-project' | null; actions: ProjectActions; onNewProject: () => void };
