import { panelStore } from '../../state/panel-store.ts';
import type { DragMarks } from '../../state/models/page-view-models.ts';


const none: DragMarks = { dragging: null, row: null, section: null, tab: null };

export const dragMarks = () => panelStore.dragMarks.getSnapshot().model as DragMarks;
export const markDrag = (marks: Partial<DragMarks>) => panelStore.dragMarks.publish({ ...dragMarks(), ...marks });
export const clearDragMarks = () => panelStore.dragMarks.publish(none);
/** Drops only the landing marks, keeping the dragged row dimmed. */
export const clearDropMarks = () => markDrag({ row: null, section: null, tab: null });
