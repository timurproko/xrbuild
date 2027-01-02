// The live Pointer and Input test (pointer-input): the Controller switch, Ray pointer's and Dot's Modes, the pointer's look
// and Input change while the headset app runs, through the run's temporary settings, and the wearer says what changed
// (docs/pc-checks.md).
import { observeHeadset } from './immersive.mjs';
import { askDuringReading } from './observations.mjs';
import { judgeLiveAnswer } from './live-evidence.mjs';
import { windowOf } from './summaries.mjs';
import { dialogSettings } from './dialog-copy.mjs';
import { YES_NO, yesNoOther } from './answers.mjs';

// Each step saves its start in the disposable copy, so every live change begins from a known look whichever step ran
// before it. Live Pointer starts with both inputs in each Mode, the hand's dot saved on so it stays when its ray goes. Hand
// ray is off for Live Input, as it is by default, so only a finger touch reaches the panel.
export const LIVE_START = {
  models: { general: { inputs: ['controller'], controllerModels: 'realistic' } },
  pointer: { general: { inputs: ['hand','controller'], controllerModels: 'realistic', handRay: true }, pointer: { rayColor: '#ffffff', rayDot: true, handDot: true, controllerDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } },
  input: { general: { inputs: ['controller'], controllerModels: 'realistic', handRay: false } },
};
const question = (label, text) => ({ label, question: text, choices: YES_NO, display: { question: text } });
const change = (label, headset, text, setting, value) => ({ ...question(label, text), headset,
  display: { question: text, settings: dialogSettings([setting, value]) },
});
// Leaning back exposes a dot drawn through the wrong view.
const onTip = ray => ({ ...question(`${ray[0].toUpperCase()}${ray.slice(1)} ray dot on tip`, `Aim a ${ray} ray at a button and lean back 30 cm. Is the dot on the tip?`),
  choices: yesNoOther('If the two eyes show different dot positions, neither answer describes the view and the page cannot read that difference.'),
});
const rays = (controller, hand) => ({ controllerModels: 'realistic', controllerRay: controller, handRay: hand });
const dots = (hand, controller) => ({ pointer: { rayDot: hand || controller, handDot: hand, controllerDot: controller } });
const aim = height => question(`${height[0].toUpperCase()}${height.slice(1)} aim`, `Aim at a button from ${height} height. Is the dot round and on top?`);
/** What each step asks, in order. A step with `headset` first makes that change in the running app, then asks. */
export const LIVE_STEPS = {
  models: [
    question('Models in hands', 'Hold both controllers. Do you see both models?'),
    question('Model buttons', 'Press a trigger, grip or button. Does it move on the model?'),
    aim('waist'), aim('chest'), aim('eye'),
  ],
  pointer: [
    question('Pointer start', 'Hold both controllers. Do you see both models and rays?'),
    change('Controller Off', { controllerModels: 'simple', controllerRay: true }, 'Did the models disappear?', 'Controller', false),
    change('Controller On', { controllerModels: 'realistic', controllerRay: true }, 'Did the models return?', 'Controller', true),
    change('Ray pointer Hands', rays(false, true), 'Did the controller rays disappear?', 'Ray pointer Mode', 'Hands'),
    question('Hand rays', 'Put down the controllers. Do both raised hands have rays?'),
    onTip('hand'),
    change('Ray pointer Controllers', rays(true, false), 'Did the hand rays disappear?', 'Ray pointer Mode', 'Controllers'),
    question('Hand dot pinch', 'Aim your hand dot at a button and pinch. Did it press?'),
    change('Ray pointer both', rays(true, true), 'Did the hand rays return?', 'Ray pointer Mode', 'Hands and Controllers'),
    change('Dot Controllers', dots(false, true), 'Aim a hand ray at a button. Is its dot gone?', 'Dot Mode', 'Controllers'),
    change('Dot Hands', dots(true, false), 'Did the hand dot return?', 'Dot Mode', 'Hands'),
    question('Controller without dot', 'Aim a controller at a button. Is its ray there without a dot?'),
    change('Dot both', dots(true, true), 'Did the controller dot return?', 'Dot Mode', 'Hands and Controllers'),
    onTip('controller'),
    change('Ray Colour red', { pointer: { rayColor: '#ff3b30' } }, 'Are the rays red?', 'Ray pointer color', 'Red'),
    change('Dot Style Ring', { pointer: { dotStyle: 'ring' } }, 'Is the dot a ring?', 'Dot Style', 'Ring'),
    change('Dot Scale 3', { pointer: { dotScale: 3 } }, 'Is the dot about three times bigger?', 'Dot Scale', 3),
    change('Dot Colour yellow', { pointer: { dotColor: '#ffd60a' } }, 'Is the dot yellow?', 'Dot color', 'Yellow'),
    change('Ray pointer None', rays(false, false), 'Did the rays disappear?', 'Ray pointer Mode', 'None'),
    change('Dot None', dots(false, false), 'Aim at a button. Is the dot gone?', 'Dot Mode', 'None'),
  ],
  input: [
    question('Controllers only', 'Hold both controllers. Do you see a ray and a model in each hand?'),
    change('Hands added', { hands: true }, 'Put down the controllers and touch a button. Did it press?', 'Input', 'Hands and Controllers'),
    question('Picked up', 'Pick up both controllers. Are both rays and models back?'),
    change('Controllers removed', { controllers: false }, 'Did the controller rays and models disappear?', 'Input', 'Hands'),
    change('Controllers back', { controllers: true }, 'Are the controller rays and models back?', 'Input', 'Hands and Controllers'),
  ],
};
export const SAVED_AFTER_STOP = 'Saved after Stop';
/** The saved Run values a live change must never write; Live Pointer compares them after Stop with those it launched with. */
export const LIVE_SAVED_FIELDS = ['general.inputs','general.controllerModels','general.controllerRay','general.handRay','pointer.rayColor','pointer.rayDot','pointer.handDot','pointer.controllerDot','pointer.dotStyle','pointer.dotScale','pointer.dotColor'];
export const LIVE_LABELS = [...Object.values(LIVE_STEPS).flat().map(s => s.label), SAVED_AFTER_STOP];
const valueAt = (values, field) => JSON.stringify(field.split('.').reduce((value, key) => value?.[key], values) ?? null);

/** One step of the test on its own run of the disposable copy. */
export async function collectLive(run, part, io) {
  const { step, api, sleep, ask, reading, relaunch, advance } = io;
  const rows = [], record = row => { rows.push(row); reading(row); }, settings = `/api/projects/${run.id}/portable-run`;
  let launched = null;
  await relaunch(() => observeHeadset(run, LIVE_START[part], api, sleep, step, async (read, { lane, mode, document }, stop) => {
    launched = (await api(run.port, 'GET', settings)).values;
    for (const { label, headset, question, choices, display } of LIVE_STEPS[part]) {
      // A live change needs the running app; moved on before it drew, the step only asks and records what is missing.
      if (headset && !stop.noFrame) await api(run.port, 'PUT', `/api/projects/${run.id}/runtime-settings`, { run: run.startedMs, headset });
      const { answer, baseline, heads, reading: seen } = await askDuringReading(() => ask(question, choices, stop.noFrame && display ? {question:display.question} : display), read, sleep);
      const movedOn = stop.moved();
      const verdict = movedOn ? { state: 'unconfirmed' } : judgeLiveAnswer(label, answer, baseline, heads);
      record({ lane, mode, document, label, ...(headset ? { live: headset } : {}), ...seen, verdict, ...(movedOn ? { movedOn } : {}) });
    }
  }, advance, 'App open'));
  if (part !== 'pointer') return rows;
  // observeHeadset has stopped the run by now, so its temporary choices must be gone and the saved values as launched.
  const saved = (await api(run.port, 'GET', settings)).values, layer = await api(run.port, 'GET', `/api/projects/${run.id}/runtime-settings`);
  record({ label: SAVED_AFTER_STOP, saved: { changed: LIVE_SAVED_FIELDS.filter(field => valueAt(launched, field) !== valueAt(saved, field)), temporaryCleared: !layer?.headset } });
  return rows;
}

// A healthy dot is drawn 1 mm in front of the hit its beam ends at; past 5 mm, the default dot's radius, it leaves the tip.
const DOT_TIP_LIMIT_MM = 5;
const tipGap = mm => mm === undefined || mm === null ? '' : `, drawn ${mm} mm from the ray's tip${mm > DOT_TIP_LIMIT_MM ? ' (WRONG: away from the tip)' : ''}`;
const millimetres = ([low, high]) => low === high ? `${low} mm` : `${low} to ${high} mm`;
/**
 * The Live Pointer check's own failures, for the run's outcome: a saved value a live change wrote, temporary settings kept after
 * Stop, and a dot drawn away from its ray's tip, once at its farthest since every row after a stray draw reads it again.
 */
export function liveFaults(rows) {
  const saved = rows.find(row => row.saved)?.saved;
  const away = rows.map(row => windowOf(row).dotToTipMm?.[1]).filter(mm => mm > DOT_TIP_LIMIT_MM);
  return [saved?.changed.length ? 'Saved settings changed.' : '', saved && !saved.temporaryCleared ? 'Temporary settings kept after Stop.' : '',
    away.length ? `Dot ${Math.max(...away)} mm from the ray's tip.` : '',
    ...rows.filter(row => row.verdict?.state === 'wrong').map(row => `${row.label}: ${answerResult(row)}.`)].filter(Boolean);
}

export const liveGaps = rows => rows.filter(row => row.verdict?.state === 'unconfirmed').map(row => `${row.label}: ${answerResult(row)}.`);

function answerResult({ verdict, movedOn }) {
  const answer = verdict?.answer ? `${verdict.answer}, ` : '';
  if (movedOn) return 'unconfirmed: moved on';
  if (verdict?.state === 'wrong') return `${answer}WRONG: ${verdict.expectedSeen ? 'the page showed it' : 'the page did not show it'}`;
  if (verdict?.state === 'unconfirmed') return `${answer}unconfirmed${verdict.answer ? ': no reading for this answer' : ''}`;
  return `${answer}confirmed`;
}
/**
 * One line per answer with what the page showed while its question was open: each distinct input count in order, and from its
 * controller diagnostic the models and model load states, whether the dot was on a control, its distance from the aim and its
 * farthest from the ray's tip; then whether the saved values held after Stop.
 */
export function liveResults(rows) {
  const lines = ['Live Pointer and Input (the answers are in the report; these are the page\'s readings while each question was open):'];
  for (const row of rows) {
    if (row.saved) {
      const { changed, temporaryCleared } = row.saved;
      lines.push(`  ${row.label}: ${changed.length ? `WRONG: the saved ${changed.join(', ')} changed` : 'saved Input and Pointer unchanged'}; the run's temporary settings ${temporaryCleared ? 'are gone' : 'are still held (WRONG)'}`);
      continue;
    }
    const w = windowOf(row), counts = w.counts.length ? `${w.counts.map(c => `${c.hands}:${c.controllers}:${c.tracked}`).join(', then ')} (hands:controllers:tracked)` : 'no input counts';
    lines.push(`  ${row.label}: ${counts}, ${w.diagnostics ? `page models ${w.models.join(', ')}, model ${w.loads.join(', ')}, dot ${w.hit ? 'on a control' : 'on no control'}${w.dotToAimMm ? ` ${millimetres(w.dotToAimMm)} from aim` : ''}${tipGap(w.dotToTipMm?.[1])}` : 'no fresh controller diagnostic'}${row.verdict ? `; ${answerResult(row)}` : ''}`);
  }
  return lines;
}
