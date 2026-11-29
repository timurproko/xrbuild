import path from 'node:path';
import { REPO } from '../../src/env.ts';

// Package scripts run from packages/control-panel, which is protected product source.
// Keep fixtures in core's allowed artifact root unless the runner selects external scratch.
export function debugScratchRoot(env: Pick<NodeJS.ProcessEnv, 'XRB_TEST_ROOT'> = process.env): string {
  return path.resolve(env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'));
}
