// What status-bar.js, console.js, rebuild-dialog.js, name-editor.js and session-closed.js draw with. console-views.js loads this module in the browser.
export { drawStatusBar } from './status-bar.tsx';
export { drawConsole } from './drawer.tsx';
export { drawRebuildDialog } from './rebuild-dialog-view.tsx';
export { drawUpdateConflict } from './update-conflict-view.tsx';
export { drawUpdateChanges } from './update-review-view.tsx';
export type { StatusBarModel, StatusBarView, StatusItemView, MoreItemView, ConsoleTabView, StatusBarHandlers } from './status-bar.tsx';
export type { ConsoleModel, ConsoleView, ConsoleHandlers, ChipView, LogRowView, JobCardView } from './drawer.tsx';
export { createElement } from 'react';
export { drawInto } from '../../design-system/components/draw.tsx';
export { NameEditor } from '../../design-system/composites/name-editor.tsx';
export { drawSessionClosedHeader } from './status-dialogs.tsx';
