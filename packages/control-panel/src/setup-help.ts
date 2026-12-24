import { spawn } from 'node:child_process';
import { setupHelpLink } from '../ui/shared/models/setup-help.js';

/** Fixed Windows URL handler; callers supply only a freshly resolved declaration URL, never request data. */
export async function openSetupHelp(url: string, start: typeof spawn = spawn): Promise<void> {
  const link = setupHelpLink({ text: 'Help', url })!;
  await new Promise<void>((resolve, reject) => {
    const child = start('rundll32.exe', ['url.dll,FileProtocolHandler', link.url], { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}
