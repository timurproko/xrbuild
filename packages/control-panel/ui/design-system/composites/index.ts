// The panel's composites: components built on the design-system primitives that stand for one thing the panel does more
// than once (a dialog, a progress dialog, a declared setting, a menu, a search bar, an empty list, a name editor). Their
// behaviour lives in hooks beside them; nothing here may import a store, a feature or a controller
// (test/composites-boundary.test.ts).
export { Dialog, DialogClose, DialogCornerActions, DialogHeader, type DialogCloseProps, type DialogProps } from './dialog.tsx';
export { EmptyState } from './empty-state.tsx';
export { FormField, type FormFieldProps } from './form-field.tsx';
export { Menu, MenuItem, MenuLink, Popover, type MenuProps } from './menu.tsx';
export { NameEditor, useNameEditor, type NameEditorProps, type NameEditorType } from './name-editor.tsx';
export { ProgressDialog, ProgressStatus, type ProgressDialogProps, type ProgressParts, type ProgressState, type ProgressStatusProps } from './progress.tsx';
export { PropertyField, type Property, type Surface } from './property-field.tsx';
export { Recovery, type RecoveryProps } from './recovery.tsx';
export { SearchBar, SearchField, type SearchFieldProps } from './search-field.tsx';
export { useAutoclose, type AutocloseStorage } from './use-autoclose.ts';
export { useFloatingMenu } from './use-floating-menu.ts';
