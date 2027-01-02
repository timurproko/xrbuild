import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { GEMMA_TERMS_VERSION } from '../ui/shared/models/voice-terms.ts';

const termsFile = (directory: string) => path.join(directory, 'voice-model-terms.json');

export async function gemmaTermsAccepted(directory: string): Promise<boolean> {
  try {
    const value = JSON.parse(await fs.readFile(termsFile(directory), 'utf8')) as { gemma?: unknown };
    return value?.gemma === GEMMA_TERMS_VERSION;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) return false;
    throw error;
  }
}

export async function acceptGemmaTerms(directory: string): Promise<void> {
  await fs.mkdir(directory, { recursive: true });
  const file = termsFile(directory), temporary = `${file}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    await fs.writeFile(temporary, JSON.stringify({ gemma: GEMMA_TERMS_VERSION }), { flag: 'wx', mode: 0o600 });
    await fs.rename(temporary, file);
  } finally { await fs.rm(temporary, { force: true }); }
}
