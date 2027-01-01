import fs from 'node:fs/promises';

export const heldByAnotherProgram = (error: unknown) => ['EPERM', 'EBUSY', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '');

// On Windows, even a reader can briefly block replacement of a file or a move of its containing folder.
export async function retryHeldRename(from: string, to: string, rename: (from: string, to: string) => Promise<void> = fs.rename, platform = process.platform): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try { return await rename(from, to); }
    catch (error) {
      if (platform !== 'win32' || !heldByAnotherProgram(error) || attempt >= 9) throw error;
      await new Promise((resolve) => setTimeout(resolve, 15 * (attempt + 1)));
    }
  }
}
