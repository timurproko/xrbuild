// Speech input on recorded speech: the clips in test/speech/clips (neural voices, five languages) go through the same
// recogniser, language identification and controller the app runs, into the test app held in memory (src/test-app).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createMicrophone, microphoneFailure, MICROPHONE_MESSAGES } from '../src/speech/capture.ts';
import { clip, speak, speechFiles, speechRig, withPause } from './speech/support.mjs';

let files;
before(async () => { files = await speechFiles(); });

const rigs = [];
const rig = async options => { const made = await speechRig({ files, ...options }); rigs.push(made); return made; };
after(() => { for (const made of rigs) made.controller.dispose(); });

/** A text field of the app that dictation can fill, as an app would declare one through `registerControl`. */
function registerNote(app) {
  const field = { text: '' };
  app.registry.registerControl({
    id: 'note', kind: 'text', label: 'Note', read: () => ({ value: field.text, enabled: true, visible: true, focus: app.registry.focus === 'note' }),
    perform: action => { if (action.type === 'fill') field.text = action.text; },
  });
  return field;
}

test('speech in five languages runs the same commands, and the language follows the speaker (intent: language switching)', async () => {
  const { app, controller, turns } = await rig();
  const said = [['uk-size-7', 'uk'], ['pl-color-blue', 'pl'], ['de-decoration-off', 'de'], ['en-continue', 'en'], ['ru-continue', 'ru']];
  for (const [name] of said) await speak(controller, clip(`${name}.wav`));
  assert.deepEqual(turns.map(event => [event.turn.language, event.turn.outcome.status]), said.map(([, language]) => [language, 'ran']));
  // Each language did its own command: a colour, the decoration, a size, then the next step, which the second Continue cannot pass without a name.
  assert.equal(app.value('color'), 'blue');
  assert.equal(app.value('decoration'), false);
  assert.equal(app.value('size'), 7);
  assert.equal(app.current, 'card', 'the second Continue is refused on Card while To and From are empty, so the step stays');
});

test('a sentence said into a focused text field is the field\'s text, and "done" gives the voice back to commands (intent: the dictation and command boundary)', async () => {
  const { app, assistant, controller, turns } = await rig();
  const note = registerNote(app);
  assistant.registry.setFocus('note');
  await speak(controller, clip('en-continue.wav'));
  // "Let's continue" is a command on any other screen; into a field it is only words.
  assert.equal(app.current, 'customize');
  assert.match(note.text, /continue/i);
  await speak(controller, clip('pl-dictation.wav'));
  assert.match(note.text, /continue.+Anna Nowak/is, 'a second sentence is added after the first');
  await speak(controller, clip('pl-done.wav'));
  assert.equal(assistant.registry.focus, undefined);
  await speak(controller, clip('pl-color-blue.wav'));
  assert.equal(app.value('color'), 'blue');
  assert.deepEqual(turns.map(event => event.turn.outcome.status), ['ran', 'ran', 'declined', 'ran']);
});

test('words still being corrected never act: one finished sentence is one action (intent: no repeated actions from partial words)', async () => {
  const { app, assistant, controller, states } = await rig({ values: { color: 'red' } });
  const heard = [], ran = [];
  assistant.subscribe(event => { if (event.type === 'heard') heard.push(event.text); if (event.type === 'ran') ran.push(event.descriptions); });
  await speak(controller, clip('en-gold-and-next.wav'));
  assert.deepEqual(heard, ['Change the color to gold and go to the next step.']);
  assert.deepEqual(ran, [['Color: Gold', 'Press Continue']]);
  assert.equal(app.current, 'card');
  const shown = new Set(states.map(snapshot => snapshot.partial).filter(Boolean));
  assert.ok(shown.size >= 3, `the words were shown as they were heard, changing: ${[...shown].join(' | ')}`);
});

test('a speaker who stops to think mid-sentence still says one sentence (intent: one sentence, one turn)', async () => {
  // English has an end-of-turn model and German has none: each ends the sentence its own way.
  for (const name of ['en-gold-and-next', 'de-gold-and-next']) {
    const { app, controller, turns } = await rig({ values: { color: 'red' } });
    await speak(controller, withPause(clip(`${name}.wav`), 0.8));
    assert.equal(turns.length, 1, `${name}: ${turns.map(event => event.turn?.text ?? event.text).join(' / ')}`);
    assert.equal(app.value('color'), 'gold');
    assert.equal(app.current, 'card');
  }
});

test('speech clearly in a language that is turned off runs nothing and is answered in the person\'s language, naming no language (intent: the chosen languages)', async () => {
  const { app, controller, turns } = await rig({ settings: { languages: ['ru', 'de'] }, values: { color: 'red' } });
  await speak(controller, clip('en-gold-and-next.wav'));
  // Russian is the first chosen language, so the speaker's language until a sentence says otherwise.
  assert.deepEqual(turns.map(event => [event.type, event.language]), [['refused', 'ru']]);
  assert.deepEqual(controller.snapshot.result, { kind: 'refused', text: 'Не удалось понять' });
  assert.equal(app.value('color'), 'red');
  assert.equal(app.current, 'customize');
});

test('one Russian sentence heard as Ukrainian does not keep the next ones in Ukrainian (intent: language switching)', async () => {
  // TinyLID gives ru-teddy-and-continue to Ukrainian at 0.99 of the two languages, ru-color-blue to Russian at 0.81 and
  // ru-go-back to Ukrainian at 0.88: Russian wins when it leads, and Ukrainian needs more than that after a Russian sentence.
  const { controller, turns } = await rig();
  for (const name of ['ru-teddy-and-continue', 'ru-color-blue', 'ru-go-back']) await speak(controller, clip(`${name}.wav`));
  assert.deepEqual(turns.slice(1).map(event => event.turn.language), ['ru', 'ru'], turns.map(event => `${event.turn.language}: ${event.turn.text}`).join(' | '));
});

test('a short German word that TinyLID takes for Ukrainian stays German after German (intent: language switching)', async () => {
  // TinyLID gives de-done ("Fertig.") to Ukrainian at 0.88 among the five languages.
  const { controller, turns } = await rig();
  for (const name of ['de-decoration-off', 'de-done']) await speak(controller, clip(`${name}.wav`));
  assert.deepEqual(turns.map(event => event.turn.language), ['de', 'de'], turns.map(event => `${event.turn.language}: ${event.turn.text}`).join(' | '));
});

test('a fixed spoken language recognises speech in another language instead of refusing it (intent: Spoken language)', async () => {
  const { app, controller, turns } = await rig({ settings: { spoken: 'pl' } });
  await speak(controller, clip('de-decoration-off.wav'));
  await speak(controller, clip('pl-color-blue.wav'));
  assert.deepEqual(turns.map(event => [event.type, event.turn?.language]), [['turn', 'pl'], ['turn', 'pl']]);
  assert.equal(app.value('color'), 'blue');
});

test('speech that can be a chosen language is never refused as another, under any choice of languages (intent: the chosen languages)', async () => {
  // TinyLID often names a language that is not chosen for a short sentence: it hears ru-continue as Kyrgyz (0.66), ru-size-7
  // as Belarusian and de-go-back as Japanese. No clip is heard as Slovak; these are the nearest cases.
  const { CLIPS } = await import('./speech/manifest.mjs');
  const { createLocalEngine } = await import('../src/speech/runtime.ts');
  const { judge } = await import('../src/speech/language.ts');
  const engine = createLocalEngine(files), five = ['en', 'ru', 'uk', 'pl', 'de'];
  const choices = Array.from({ length: 31 }, (_, bits) => five.filter((_, i) => (bits + 1) & (1 << i)));
  const refused = [], strangers = [];
  for (const entry of CLIPS) {
    // The choice changes only each chosen language's share; a refusal reads the share of every language.
    const reading = await engine.identify(clip(entry.file), five, 0.3, 20);
    const top = engine.codes[reading.raw.indexOf(Math.max(...reading.raw))];
    if (!five.includes(top)) strangers.push(`${entry.file} as ${top}`);
    for (const chosen of choices.filter(list => list.includes(entry.language))) {
      const verdict = judge(reading, engine.codes, chosen);
      if (verdict?.outside) refused.push(`${entry.file} among ${chosen.join('+')} as ${verdict.outside.code} ${verdict.outside.p.toFixed(2)}`);
    }
  }
  assert.ok(strangers.length >= 5, `clips heard mostly as a language that is not chosen: ${strangers.join(', ')}`);
  assert.deepEqual(refused, []);
});

test('in Push to talk nothing is heard until the button goes down, and the sentence ends when it goes up (intent: Listening)', async () => {
  const { app, controller, turns } = await rig({ settings: { listening: 'push' } });
  await speak(controller, clip('en-continue.wav'), { pause: 0.5 });
  assert.equal(turns.length, 0, 'speech without the button is not heard');
  assert.equal(app.current, 'customize');
  await controller.press();
  const audio = clip('en-continue.wav');
  for (let at = 0; at < audio.length; at += 1600) await controller.feed(audio.subarray(at, Math.min(at + 1600, audio.length)));
  await controller.release();
  await controller.idle();
  assert.equal(turns.length, 1);
  assert.equal(app.current, 'card');
});

test('a microphone that is refused, missing or taken says so, and listening does not start (intent: a refused or missing microphone)', async () => {
  for (const [name, reason] of [['NotAllowedError', 'denied'], ['NotFoundError', 'missing'], ['NotReadableError', 'busy']]) {
    assert.equal(microphoneFailure(Object.assign(new Error(name), { name })), reason);
    const microphone = createMicrophone({ mediaDevices: { getUserMedia: async () => { throw Object.assign(new Error(name), { name }); } } });
    const { controller } = await rig({ microphone });
    assert.equal(controller.snapshot.state, 'blocked');
    assert.equal(controller.snapshot.mic, reason);
    assert.ok(MICROPHONE_MESSAGES[reason].length > 10);
  }
  assert.equal(microphoneFailure(new Error('anything else')), 'failed');
});

/** Microphone lists as a browser gives them: labels only after permission, ids that are not names. */
function fakeDevices(listed) {
  const asked = [];
  return { asked, getUserMedia: async constraints => { asked.push(constraints.audio.deviceId?.exact ?? 'default'); return { getAudioTracks: () => [{ getSettings: () => ({ deviceId: constraints.audio.deviceId?.exact ?? 'id-default' }) }], getTracks: () => [{ stop() {} }] }; },
    enumerateDevices: async () => listed.map(([label, deviceId]) => ({ kind: 'audioinput', label, deviceId })) };
}

test('the chosen microphone is opened by its name, and one that is not connected falls back to the system default (intent: choose the microphone)', async () => {
  const listed = [['Room microphone', 'id-room'], ['Desk USB', 'id-desk']];
  const chosen = fakeDevices(listed);
  await assert.rejects(createMicrophone({ mediaDevices: chosen }).start(() => {}, 'device:Desk USB'), { reason: 'unsupported' });
  assert.deepEqual(chosen.asked, ['default', 'id-desk']);
  const missing = fakeDevices(listed), microphone = createMicrophone({ mediaDevices: missing });
  await assert.rejects(microphone.start(() => {}, 'device:Unplugged'), { reason: 'unsupported' });
  assert.deepEqual(missing.asked, ['default']);
  assert.equal(microphone.fellBack, true);
  const plain = fakeDevices(listed);
  await assert.rejects(createMicrophone({ mediaDevices: plain }).start(() => {}, 'default'), { reason: 'unsupported' });
  assert.deepEqual(plain.asked, ['default']);
});

test('changing the microphone setting while listening reopens the microphone on the new one and says when it is missing (intent: choose the microphone)', async () => {
  const opened = [];
  let fellBack = false;
  const microphone = { start: async (_onChunk, device) => { opened.push(device); fellBack = device === 'device:Unplugged'; }, stop() { opened.push('stop'); }, get fellBack() { return fellBack; } };
  const { assistant, controller } = await rig({ microphone });
  assistant.settings = { ...assistant.settings, microphone: 'device:Unplugged' };
  await controller.sync();
  assert.deepEqual(opened, ['default', 'stop', 'device:Unplugged']);
  assert.equal(controller.snapshot.micFallback, true);
  assert.equal(controller.snapshot.state, 'listening');
});

test('recognition stays within the accuracy bar in every language, one turn per sentence said close after the last (intent: measured word error)', async () => {
  // Every clip of each language, short commands most of them, said one after another as people do: 0.3 s of quiet before
  // each and 2.2 s after it, the clip's own trailing quiet included. A regression in the models, the language rules or the
  // end of a turn fails the bars; clip-to-clip noise does not.
  const { measure, summarize } = await import('./speech/measure.mjs');
  const rows = await measure();
  for (const row of summarize(rows)) {
    assert.ok(row.wer <= 0.15, `${row.language}: word error ${(row.wer * 100).toFixed(1)}% over 15%`);
    assert.ok(row.languageRight >= 0.6, `${row.language}: language right ${(row.languageRight * 100).toFixed(0)}% under 60%`);
    assert.equal(row.oneTurn, 1, `${row.language}: a sentence was split or merged`);
  }
  assert.deepEqual(rows.filter(row => row.refused).map(row => row.file), [], 'no sentence in a chosen language is refused');
});

// One language is turned on for each language here: these tests are about what the words do, and telling short Russian from
// Ukrainian is XR2-1440's, measured in the accuracy test above.
const FIVE = ['en', 'ru', 'uk', 'pl', 'de'];
const heardAs = turns => turns.map(event => event.type === 'turn' ? `${event.turn.language}: ${event.turn.text}` : `refused as ${event.language}: ${event.text}`);

test('recorded speech: Cancel in the order window closes it and undoes nothing, a Quantity of 10 is set and "step number three" opens the Card step, in five languages', async () => {
  for (const language of FIVE) {
    const { app, controller, turns } = await rig({ scene: 'review', settings: { languages: [language] } });
    app.values.set('quantity', 3);
    app.show('review-dialog');
    await speak(controller, clip(`${language}-window-cancel.wav`));
    assert.deepEqual([language, app.current, app.value('quantity')], [language, 'review', 3], heardAs(turns).join(' | '));
    app.values.set('quantity', 1);
    await speak(controller, clip(`${language}-quantity-10.wav`));
    assert.deepEqual([language, app.value('quantity')], [language, 10], heardAs(turns).join(' | '));
    await speak(controller, clip(`${language}-step-3.wav`));
    assert.deepEqual([language, app.current], [language, 'card'], heardAs(turns).join(' | '));
  }
});

test('recorded speech into a field: next moves on, naming the card style leaves the field and sets it, an ordinary sentence is written and "delete the last word" removes one, in five languages', async () => {
  for (const language of FIVE) {
    const { app, controller, turns } = await rig({ scene: 'card', settings: { languages: [language] } });
    app.registry.setFocus('to');
    await speak(controller, clip(`${language}-field-name.wav`));
    const name = app.value('to');
    assert.ok(name, `${language}: the name is written in To (${heardAs(turns).at(-1)})`);
    await speak(controller, clip(`${language}-field-next.wav`));
    assert.deepEqual([language, app.value('to'), app.registry.focus], [language, name, 'from'], heardAs(turns).join(' | '));
    await speak(controller, clip(`${language}-field-style.wav`));
    assert.deepEqual([language, app.value('card-style'), app.registry.focus, app.value('from')], [language, 'festive', undefined, ''], heardAs(turns).join(' | '));
    app.registry.setFocus('to');
    await speak(controller, clip(`${language}-field-text.wav`));
    const written = app.value('to');
    assert.ok(written.startsWith(`${name} `) && written.split(' ').length > name.split(' ').length + 2, `${language}: the sentence is written whole after the name: ${written}`);
    await speak(controller, clip(`${language}-delete-word.wav`));
    assert.equal(app.value('to'), written.replace(/\s*\S+$/u, ''), `${language}: only the last word goes`);
  }
});
