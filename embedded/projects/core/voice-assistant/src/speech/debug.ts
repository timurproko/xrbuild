import type { SpeechController, SpeechSnapshot } from './controller.ts';

/** The part of `runtime.debug` this needs, so a test can pass a recorder. */
export interface DebugSink {
  declare(topic: string, declaration: { title: string; group: string; kind: 'metrics'; fields: Array<{ key: string; label?: string; unit?: string; good?: number; warn?: number }> }): boolean;
  publish(topic: string, values: Record<string, number | string | null>): boolean;
}

export const VOICE_TOPIC = 'app.voice';
export const VOICE_TIMING_TOPIC = 'app.voice.timing';

/**
 * Shows the Debug module what the voice is doing (topic "Voice") and where the last sentence spent its time (topic "Voice timing").
 * The words heard are personal, so they are published only when `showText()` says the person asked for transcripts.
 */
export function publishSpeechDebug(debug: DebugSink, controller: SpeechController, showText: () => boolean): () => void {
  debug.declare(VOICE_TOPIC, {
    title: 'Voice', group: 'Voice Assistant', kind: 'metrics',
    fields: [{ key: 'state', label: 'Listening' }, { key: 'mic', label: 'Microphone' }, { key: 'models', label: 'Speech models' }, { key: 'language', label: 'Language' },
      { key: 'source', label: 'Language from' }, { key: 'result', label: 'Last result' }, { key: 'heard', label: 'Heard' }],
  });
  debug.declare(VOICE_TIMING_TOPIC, {
    title: 'Voice timing', group: 'Voice Assistant', kind: 'metrics',
    fields: [{ key: 'audio', label: 'Sentence', unit: 's' }, { key: 'firstWord', label: 'First word at', unit: 's' }, { key: 'endOfTurn', label: 'End of turn at', unit: 's' },
      { key: 'recognition', label: 'Recognition', unit: 'ms', good: 1500, warn: 4000 }, { key: 'language', label: 'Language check', unit: 'ms', good: 100, warn: 400 },
      { key: 'afterEnd', label: 'After the end of speech', unit: 'ms', good: 800, warn: 2000 }, { key: 'command', label: 'Command', unit: 'ms', good: 100, warn: 500 }],
  });
  let timing: SpeechSnapshot['timing'] = null;
  const send = (snapshot: SpeechSnapshot) => {
    debug.publish(VOICE_TOPIC, {
      state: snapshot.state, mic: snapshot.mic, models: snapshot.models.state, language: snapshot.language, source: snapshot.languageSource,
      result: snapshot.result?.kind ?? null, heard: showText() ? (snapshot.partial || snapshot.final).slice(0, 200) : null,
    });
    if (snapshot.timing && snapshot.timing !== timing) {
      timing = snapshot.timing;
      const t = snapshot.timing;
      debug.publish(VOICE_TIMING_TOPIC, { audio: t.audioSeconds, firstWord: t.firstWordAt, endOfTurn: t.endOfTurnAt, recognition: t.asrMs, language: t.lidMs, afterEnd: t.afterEndMs, command: t.commandMs });
    }
  };
  send(controller.snapshot);
  return controller.subscribe(event => { if (event.type === 'state') send(event.snapshot); });
}
