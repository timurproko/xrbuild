/** What a drag in the project list marks: the dragged row, the row or section it would land at, and a hovered tab. */
export type DragMarks = { dragging: string | null; row: { id: string; position: 'before' | 'after' } | null; section: number | null; tab: string | null };

export type Rate = { value: string; tone: string; tooltip: string };

export type HeaderRatesModel = { page: Rate; hands: Rate | null };

export type RunDockModel = { running: boolean; hidden: boolean; disabled: boolean; title: string; paused: boolean; pauseEnabled: boolean };

export type ProjectToolsModel = { folder: { id: string; label: string } | null; hasManifest: boolean; disabled: boolean; bundled: boolean; manifestUrl: string; onChoose: (action: string, element: HTMLElement) => void };

export type IconMenuModel = { custom: boolean; color: string; hasModel: boolean };

export type VersionMenuModel = { patch: string; minor: string; major: string };
