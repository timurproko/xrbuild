import type { SetupHelpLink } from '../shared/models/setup-help.js';
export const prerequisiteSetupFixture: Readonly<{
  title: string; status: string; details: string; label: string; helpLink: Readonly<SetupHelpLink>;
  fileName: string; fileSize: number; installing: string; done: string; failed: string;
}>;
