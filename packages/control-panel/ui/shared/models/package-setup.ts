export interface PackagerSetupStatus {
  state: 'ready' | 'setup-required' | 'unavailable';
  reason?: string;
  /** HTTPS terms to acknowledge explicitly before installing third-party tools. */
  termsUrl?: string;
  /** Optional per-prerequisite checklist shown in the setup dialog, in display order. */
  steps?: PackagerSetupStep[];
}

export interface PackagerSetupStep {
  id: string;
  label: string;
  state: 'ready' | 'missing' | 'blocked';
  detail?: string;
  /** A missing step the packager can install on its own through `setup({ step })`. */
  installable?: boolean;
  /** HTTPS license to acknowledge before installing this step. */
  termsUrl?: string;
  /** A missing step whose installed copy is older than the one pinned: its install is an update. */
  update?: boolean;
}
