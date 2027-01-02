import type { Tone } from './components/types.ts';

/** One status: the word a person reads and the tone it is drawn in. */
export interface StatusWord { word: string; tone: Tone }

/**
 * Every status the panel names, as its state id's word and tone. A state is written here once, with a capital first letter,
 * so Jobs, Debug Tests and the Debug widgets say it the same way. Ids stay as the server and saved data spell them.
 */
const words = <Id extends string>(list: Record<Id, StatusWord>) => Object.freeze(list);

/** A job's state in Jobs. Running is green here as everywhere else. */
export const JOB_STATUS = words({
  queued: { word: 'Queued', tone: 'busy' }, running: { word: 'Running', tone: 'run' }, done: { word: 'Done', tone: 'ok' },
  failed: { word: 'Failed', tone: 'err' }, cancelled: { word: 'Cancelled', tone: 'neutral' },
});

/** The outcome of a Debug Tests run or step. */
export const RUN_OUTCOME_STATUS = words({
  recorded: { word: 'Done', tone: 'ok' }, failed: { word: 'Failed', tone: 'err' }, interrupted: { word: 'Interrupted', tone: 'err' },
  incomplete: { word: 'Incomplete', tone: 'warn' }, stopped: { word: 'Stopped', tone: 'neutral' }, running: { word: 'Running', tone: 'run' },
});

/** The hand tracker's state the host reports. */
export const HAND_STATE_STATUS = words({
  off: { word: 'Off', tone: 'neutral' }, starting: { word: 'Starting', tone: 'busy' }, running: { word: 'Running', tone: 'run' },
  'needs-setup': { word: 'Needs setup', tone: 'busy' }, 'device-missing': { word: 'Device missing', tone: 'err' }, failed: { word: 'Failed', tone: 'err' },
});

/** Every list, for the page that draws them and the test that checks them. */
export const STATUS_LISTS = Object.freeze({ Jobs: JOB_STATUS, 'Debug Tests': RUN_OUTCOME_STATUS, 'Hand tracker': HAND_STATE_STATUS });

/** A label's first letter as a capital; the rest stays as written. */
export const capital = (text: string): string => text ? `${text[0].toUpperCase()}${text.slice(1)}` : text;

/** The word for a state id, or the id itself with a capital and spaces for one the list does not know. */
export function statusWord(list: Readonly<Record<string, StatusWord>>, id: string): string {
  const known = list[id]?.word;
  if (known) return known;
  return capital(id.replace(/-/g, ' '));
}
