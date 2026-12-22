import { panelStore } from './panel-store.ts';

/** What a drag in the project list marks: the dragged row, the row or section it would land at, and a hovered tab. */
export type DragMarks = { dragging: string | null; row: { id: string; position: 'before' | 'after' } | null; section: number | null; tab: string | null };

const none: DragMarks = { dragging: null, row: null, section: null, tab: null };

export const dragMarks = () => panelStore.dragMarks.getSnapshot().model as DragMarks;
export const markDrag = (marks: Partial<DragMarks>) => panelStore.dragMarks.publish({ ...dragMarks(), ...marks });
export const clearDragMarks = () => panelStore.dragMarks.publish(none);
/** Drops only the landing marks, keeping the dragged row dimmed. */
export const clearDropMarks = () => markDrag({ row: null, section: null, tab: null });
