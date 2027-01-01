// What every window that installs something says, so each install reads alike wherever it starts.

import { CANCELLED } from './cancelled.ts';

/** An install window's title, in the panel's short pattern (Rebuilding, Rebuilt, Rebuild failed), and every job's Cancelled. */
export const INSTALL_TITLES = Object.freeze({ running: 'Installing', done: 'Installed', failed: 'Install failed', cancelled: CANCELLED });
export type InstallState = keyof typeof INSTALL_TITLES;

/**
 * The line under an install window's title: the item alone, as the title already says Installing. A job named
 * "Install Packaging library (headset)" reads "Packaging library (headset)", and "Set up package tools (headset)"
 * reads "Package tools (headset)"; the job keeps its own name in Jobs.
 */
export function installedItem(name: string | null | undefined): string {
  const item = String(name ?? '').trim().replace(/^(?:install|set up)\s+/iu, '').replace(/[.…]+$/u, '');
  return item ? `${item[0].toUpperCase()}${item.slice(1)}` : '';
}
