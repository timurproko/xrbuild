// What app.js publishes for the app's workflow card (the Run, Publish and Build tabs): plain data and a few callbacks,
// never markup. The components in workflow-card.tsx draw it.
import type { SelectModel, Tone } from '../design-system/components/index.ts';

export type Surface = 'display' | 'publish' | 'build';

/** A text field of the Build and Publish forms. */
export interface TextFieldModel {
  label: string;
  name: string;
  value: string;
  className?: string;
  id?: string;
  disabled?: boolean;
  readOnly?: boolean;
  /** The hover hint. */
  title?: string;
  error?: string | null;
  autoComplete?: string;
  /** A save is under way (aria-busy on the field's wrapper). */
  busy?: boolean;
}

export type DropdownFieldModel = SelectModel & { label: string };

export interface ToggleModel {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  tooltip?: string | null;
  /** The declaration's id: the switch saves through `editRunParameter` (data-run-param). */
  runParam?: string;
  /** A save is under way (aria-busy on the label). */
  busy?: boolean;
}

export interface PlatformModel {
  selected: string;
  options: Array<{ value: string; label: string }>;
  /** Why the chosen platform cannot be used; it stays in place as a disabled tab with this as its tooltip. */
  warning: string | null;
}

/** The surface's primary action: one button, or the setup/build guard around a disabled one, with its spinner. */
export interface ActionButtonModel {
  id: string;
  label: string;
  disabled: boolean;
  busy?: boolean;
  tooltip?: string;
  ariaLabel?: string;
}
export interface ActionRowModel {
  /** A disabled button explained on hover by the span around it (a disabled button gets no hover of its own). */
  guard?: { attribute: 'data-build-hand-guard' | 'data-package-publication' | 'data-package-setup-checking'; tooltip: string; ariaLabel: string; busyGroup?: boolean };
  button: ActionButtonModel;
  /** The spinner's accessible label: inside the guard while a check runs, otherwise after the button. */
  spinner?: string | null;
}

export interface PackageDetailsModel {
  /** Lines in the field-error style (a reason or the packager's errors). */
  errors: string[];
}

export interface PublicationResultModel { tone: 'warn' | 'error'; title: string; message: string; configureHref?: string | null; status?: boolean }

export interface PublicationModel {
  publisher: DropdownFieldModel;
  slug: TextFieldModel;
  /** Present for a publisher with releases. */
  versions: null | {
    live: { select: DropdownFieldModel } | { text: string };
    next: TextFieldModel;
  };
  result: PublicationResultModel | null;
  historyError: string | null;
}

export interface BuildFormModel {
  /** Only a platform with a packager has package fields. */
  package: null | {
    title: TextFieldModel[];
    version: { name: string; value: string; busy: boolean; error: string | null };
    extra: TextFieldModel[];
    details: PackageDetailsModel;
  };
  publication: PublicationModel | null;
}

export interface LiveRowModel {
  publisher: string;
  label: string;
  url: string;
  host: string;
  tone: 'ok' | 'warn';
  tooltip: string;
  linkTooltip: string;
  /** The version and age after the address, already joined, or empty. */
  tail: string;
  busy: boolean;
  locked: boolean;
}

export interface NoticeModel {
  /** Archived is a quiet fact in grey; a tag that needs attention, such as a changed icon, is amber. */
  tags: Array<{ text: string; tone: Tone; title: string }>;
  errors: Array<{ field?: string; message: string }>;
}

export interface WorkflowActions {
  selectSurface(surface: Surface): void;
  choosePlatform(choice: string): void;
  openTools(button: HTMLElement): void;
  /** Wires the platform tabs' drag, once per element; returns what to undo on removal. */
  wirePlatform(group: HTMLElement): (() => void) | void;
  /** Wires a form's input, change and submit handling, once per element; returns what to undo on removal. */
  wireForm(form: HTMLFormElement): (() => void) | void;
  embed(embedded: boolean): void;
  build(button: HTMLButtonElement): void;
  setup(): void;
  /** Installs Headset setup's platform-tools step for a Headset Run, after its license. */
  installHeadsetTools(): void;
  installHeadsetRuntime(): void;
  removeHeadsetRuntime(): void;
  retryHeadsetRun(): void;
  publish(operation: 'publish' | 'update'): void;
  activate(): void;
  unpublish(publisher: string): void;
  /** Runs `render` between measuring `card`'s height and easing it to its new one (the Builds and Live chevrons). */
  animateHeights(render: () => void, card?: HTMLElement): void;
  /** A height transition of `ms` milliseconds started: a redraw that arrives meanwhile waits for it. */
  animating(ms: number): void;
}

export interface WorkflowModel {
  projectId: string;
  /** False for a manifest with errors: no tabs, only its notices and the tools button. */
  manifest: boolean;
  surface: Surface;
  tabs: null | { display: { disabled: boolean }; publish: boolean; build: { disabled: boolean } };
  notices: NoticeModel;
  /** The platform tab, on Run and Build. */
  platform: PlatformModel | null;
  toggles: ToggleModel[];
  packageMode?: { embedded: boolean; busy: boolean };
  /** Names the dropdowns' scope: which app and platform the shown values belong to. */
  scope: string;
  /** The Run form's general error line. */
  generalError: string;
  headsetRuntimeMessage?: string;
  headsetLaunchError?: string;
  /** a run whose saved Mode is MR but whose browser has no mixed reality: not an error */
  headsetModeMessage?: string;
  /** Whether the Run form (platform, options) is drawn: not on Publish. */
  settingsForm: boolean;
  build: BuildFormModel | null;
  action: ActionRowModel | null;
  /** A known publication requirement on a published-only platform replaces the package form and action. */
  buildPublicationText: string | null;
  /** The Builds section shows on Build for a platform with a packager; its rows come from the packages model. */
  showBuilds: boolean;
  /** Publish's Live section: where the app is published now; null when nowhere. */
  live: LiveRowModel[] | null;
  lock: null | 'run';
  /** A redraw that eases the card from `before` pixels to its new height; each request is a new object. */
  heightFrom: { before: number } | null;
  actions: WorkflowActions;
}

export interface BuildRowModel {
  key: string;
  file: string;
  folder: string;
  title: string;
  detail: string;
  tone: 'accent' | 'err';
  className: string;
  animationElapsed: number | null;
}
export interface BuildsModel { rows: BuildRowModel[]; count: number; onDelete(row: BuildRowModel): void }
