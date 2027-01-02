import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from '../src/env.ts';

/**
 * The recorded clip the voice download and staging tests serve as a model file. Its size and checksum are read from the
 * committed bytes, so recording the clip again changes nothing in those tests.
 */
const data = fs.readFileSync(path.join(REPO, 'embedded/projects/core/voice-assistant/test/speech/clips/en-color-blue.wav'));
export const VOICE_CLIP = { data, size: data.length, sha256: createHash('sha256').update(data).digest('hex') };
