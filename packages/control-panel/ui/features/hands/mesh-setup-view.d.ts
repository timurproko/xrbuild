import type { XrbProgress } from '../../design-system/design-system.js';

interface SetupProgress {
  message?: string;
  output?: string;
  progress?: XrbProgress | null;
}

interface SetupResult extends SetupProgress {
  done?: boolean;
  cancelled?: boolean;
  retry?: boolean;
}

interface SetupAdapter {
  title?: string;
  initialMessage?: string;
  initialOutput?: string;
  chooseLabel?: string;
  installing?: string;
  cancelling?: string;
  canCancel?: boolean;
  hideFileOnDone?: boolean;
  plan(): Promise<SetupProgress & { input?: { label: string; accept: string; helpLink?: unknown }; installText?: string }>;
  install(file: File | null, update: (progress: SetupProgress) => void): Promise<SetupResult>;
  error(error: unknown, stage: 'plan' | 'choose' | 'install'): SetupResult;
  cancel?(): void | Promise<void>;
  choose?(): File | null | Promise<File | null>;
  openHelp?(): void | Promise<void>;
  hide?(state: { running: boolean; done: boolean }): void;
}

export function openSetupView(options: { adapter: SetupAdapter; start?: boolean; document?: Document }): Promise<boolean>;
