import { panelStore } from '../../state/panel-store.ts';
import { useStoreSelector } from '../../state/store.ts';
import type { DragMarks } from '../../state/models/page-view-models.ts';


const none: DragMarks = { dragging: null, row: null, section: null, tab: null };

/** The class marks of one project row: dimmed while dragged, and where a drop would land. Other rows' marks do not redraw it. */
export const useRowMark = (id: string) => useStoreSelector(panelStore.dragMarks, ({ model }) =>
  `${model?.dragging === id ? ' dragging' : ''}${model?.row?.id === id ? ` drop-${model.row.position}` : ''}`);
/** Whether a drop would land in the section with this index. */
export const useSectionDropInto = (index: number) => useStoreSelector(panelStore.dragMarks, ({ model }) => model?.section === index);
/** Whether a drop would land on this sidebar tab. */
export const useTabDropTarget = (key: string) => useStoreSelector(panelStore.dragMarks, ({ model }) => model?.tab === key);

export const dragMarks = () => panelStore.dragMarks.getSnapshot().model as DragMarks;
export const markDrag = (marks: Partial<DragMarks>) => panelStore.dragMarks.publish({ ...dragMarks(), ...marks });
export const clearDragMarks = () => panelStore.dragMarks.publish(none);
/** Drops only the landing marks, keeping the dragged row dimmed. */
export const clearDropMarks = () => markDrag({ row: null, section: null, tab: null });
