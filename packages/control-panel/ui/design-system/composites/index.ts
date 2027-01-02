// The panel's composites: components built on the design-system primitives that stand for one thing the panel does more
// than once (a dialog, a progress dialog, a declared setting, a menu, a search bar, an empty list, a name editor, a toast, a
// preset menu, a loading card, an error dialog, a setup checklist). Their
// behaviour lives in hooks beside them; nothing here may import a store, a feature or a controller
// (test/composites-boundary.test.ts).
export { ContextMenu, type ContextMenuProps } from './context-menu.tsx';
export { Dialog, DialogActions, DialogClose, DialogCornerActions, DialogDescription, DialogError, DialogHeader, type DialogCloseProps, type DialogProps } from './dialog.tsx';
export { Dependencies, type DependenciesProps, type DependencyGroup, type DependencyInstall, type DependencyRow, type DependencyState, type DependencyStep } from './dependencies.tsx';
export { ErrorDialog, type ErrorDialogProps } from './error-dialog.tsx';
export { EmptyState } from './empty-state.tsx';
export { FormField, type FormFieldProps } from './form-field.tsx';
export { Menu, MenuItem, MenuLink, Popover, type MenuProps } from './menu.tsx';
export { LoadingStatus, ReloadingItems } from './loading.tsx';
export { NameEditor, useNameEditor, type NameEditorProps, type NameEditorType } from './name-editor.tsx';
export { PrerequisiteButton, PrerequisiteRow, PrerequisiteStatus, PrerequisitesCard, prerequisitePill, workingPill, type PrerequisitePill, type PrerequisiteRowProps, type PrerequisitesCardProps } from './prerequisites.tsx';
export { PresetActions, PresetList, PresetMenu, PresetNotice, PresetSave, type PresetEntry, type PresetListProps, type PresetMenuProps, type PresetSaveProps } from './preset-menu.tsx';
export { ProgressDialog, ProgressStatus, type ProgressDialogProps, type ProgressParts, type ProgressState, type ProgressStatusProps } from './progress.tsx';
export { PropertyField, type Property, type Surface } from './property-field.tsx';
export { Recovery, type RecoveryProps } from './recovery.tsx';
export { SearchBar, SearchField, type SearchFieldProps } from './search-field.tsx';
export { Toast, type ToastAction, type ToastProps, type ToastTone } from './toast.tsx';
export { useAutoclose, type AutocloseStorage } from './use-autoclose.ts';
export { useFloatingMenu } from './use-floating-menu.ts';
export { useFloatingDialog } from './use-floating-dialog.ts';
