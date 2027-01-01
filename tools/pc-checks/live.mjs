// The live Pointer and Input test (pointer-input): the Controller switch, Ray pointer's and Dot's Modes, the pointer's look
// and Input change while the headset app runs, through the run's temporary settings, and the wearer says what changed
// (docs/pc-checks.md).
import { observeHeadset } from './immersive.mjs';
import { askWhileReading } from './observations.mjs';
import { windowOf } from './summaries.mjs';
import { dialogSettings } from './dialog-copy.mjs';

// Each step saves its start in the disposable copy, so every live change begins from a known look whichever step ran
// before it. Live Pointer starts with both inputs in each Mode, the hand's dot saved on so it stays when its ray goes. Hand
// ray is off for Live Input, as it is by default, so only a finger touch reaches the panel.
export const LIVE_START = {
  models: { general: { inputs: ['controller'], controllerModels: 'realistic' } },
  pointer: { general: { inputs: ['hand','controller'], controllerModels: 'realistic', handRay: true }, pointer: { rayColor: '#ffffff', rayDot: true, handDot: true, controllerDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } },
  input: { general: { inputs: ['controller'], controllerModels: 'realistic', handRay: false } },
};
const WHEN = ['Within a second','Took longer','Did not change','Could not tell'];
const change = (label, headset, look, setting, value, cue) => ({ label, headset,
  question: `${label}: ${look}. When did it change?`, choices: WHEN,
  display: { question:cue, settings:dialogSettings([setting,value]) },
});
// Leaning back moves the head away from where the session started, where a dot drawn through a wrong view would be hidden.
const onTip = ray => ({ display:{question:`Aim the ${ray} ray and lean back: is the dot on its tip?`}, label: `${ray[0].toUpperCase()}${ray.slice(1)} ray dot on tip`, question: `Point a ${ray} ray at a button and hold it there, then lean back about 30 cm. Is the dot on the tip of the ray?`, choices: ['On the tip','Away from the tip','No dot','Could not tell'] });
// What the panel's Pointer tab sends a running app for each choice (savePointerChoice): the Controller switch and the
// controllers in Ray pointer's Mode are one controller choice, and Dot's Mode sets each input's dot.
const rays = (controller, hand) => ({ controllerModels: 'realistic', controllerRay: controller, handRay: hand });
const dots = (hand, controller) => ({ pointer: { rayDot: hand || controller, handDot: hand, controllerDot: controller } });
const aim = height => ({ display:{question:`Aim from ${height} height: is the dot round and on top?`}, label: `${height[0].toUpperCase()}${height.slice(1)} aim`, question: `Hold a controller at ${height} height and point at a button on the panel. Is the dot round and drawn on top of the panel?`, choices: ['Round, on top','Not round','Hidden by the panel','No dot','Could not tell'] });
/** What each step asks, in order. A step with `headset` first makes that change in the running app, then asks. */
export const LIVE_STEPS = {
  models: [
    { label: 'Models in hands', question: 'Controller on: hold both controllers. Are the controller models in your hands?', choices: ['In my hands','Not drawn','Not in my hands','Could not tell'] },
    { label: 'Model buttons', question: 'Press the trigger, the grip and each button. Do they move on the models?', choices: ['Trigger and buttons move','Some do not move','Nothing moves','Could not tell'] },
    aim('waist'), aim('chest'), aim('eye'),
  ],
  pointer: [
    { label: 'Pointer start', question: 'Hold both controllers and point at a button on the panel. Do you see the controller models and their rays?', choices: ['Models and rays','Rays only','Neither','Could not tell'] },
    change('Controller Off', { controllerModels: 'simple', controllerRay: true }, 'the controller models should go, leaving their rays', 'Controller', false, 'When do the models disappear?'),
    change('Controller On', { controllerModels: 'realistic', controllerRay: true }, 'the controller models should come back', 'Controller', true, 'When do the models return?'),
    change('Ray pointer Hands', rays(false, true), 'the controllers\' rays should go, leaving the models and the dot', 'Ray pointer Mode', 'Hands', 'When do the controller rays disappear?'),
    { label: 'Hand rays', question: 'Put the controllers down and raise your hands. Is there a ray from each hand?', choices: ['Ray from each hand','No hand ray','Could not tell'] },
    onTip('hand'),
    change('Ray pointer Controllers', rays(true, false), 'the rays from your hands should go, leaving a dot where each hand points', 'Ray pointer Mode', 'Controllers', 'When do the hand rays disappear?'),
    { label: 'Hand dot pinch', question: 'Point a hand at a button so its dot is on it, and pinch. Did the button press?', choices: ['Pressed','Did not press','No dot','Could not tell'] },
    change('Ray pointer both', rays(true, true), 'the rays from your hands should come back', 'Ray pointer Mode', 'Hands and Controllers', 'When do the hand rays return?'),
    change('Dot Controllers', dots(false, true), 'the dot where each hand points should go', 'Dot Mode', 'Controllers', 'When do the hand dots disappear?'),
    change('Dot Hands', dots(true, false), 'the dot where each hand points should come back', 'Dot Mode', 'Hands', 'When do the hand dots return?'),
    { label: 'Controller without dot', question: 'Pick up the controllers and point at a button on the panel. Is there a ray with no dot at its end?', choices: ['Ray, no dot','A dot too','No ray','Could not tell'] },
    change('Dot both', dots(true, true), 'the dot should come back at the end of each ray', 'Dot Mode', 'Hands and Controllers', 'When do the dots return?'),
    onTip('controller'),
    change('Ray Colour red', { pointer: { rayColor: '#ff3b30' } }, 'the rays should turn red', 'Ray pointer color', 'Red', 'When do the rays turn red?'),
    change('Dot Style Ring', { pointer: { dotStyle: 'ring' } }, 'the dot should become a ring', 'Dot Style', 'Ring', 'When does the dot become a ring?'),
    change('Dot Scale 3', { pointer: { dotScale: 3 } }, 'the dot should grow to about three times its size', 'Dot Scale', 3, 'When does the dot grow?'),
    change('Dot Colour yellow', { pointer: { dotColor: '#ffd60a' } }, 'the dot should turn yellow', 'Dot color', 'Yellow', 'When does the dot turn yellow?'),
    change('Ray pointer None', rays(false, false), 'the rays should go, leaving the models and the dot', 'Ray pointer Mode', 'None', 'When do the rays disappear?'),
    change('Dot None', dots(false, false), 'the dot should go', 'Dot Mode', 'None', 'When does the dot disappear?'),
  ],
  input: [
    { label: 'Controllers only', question: 'Controllers only, Controller on: do you see a ray and a controller model in each hand?', choices: ['Ray and model','Ray only','Neither','Could not tell'] },
    { label: 'Hands added', headset: { hands: true }, question: 'Hands are now on. Put the controllers down and touch a button on the panel with a finger. Did it respond?', choices: ['Responded','No hands drawn','Did not respond','Could not tell'], display:{question:'With controllers down, does a button respond to touch?', settings:dialogSettings(['Input','Hands and Controllers'])} },
    { label: 'Picked up', question: 'Pick up the controllers. Are the ray and the model back in each hand?', choices: ['Ray and model back','Ray only','Neither','Could not tell'] },
    { label: 'Controllers removed', headset: { controllers: false }, question: 'Controllers are now off. Did the rays and models go?', choices: ['Gone','Still drawn','Could not tell'], display:{question:'Did the controller rays and models disappear?', settings:dialogSettings(['Input','Hands'])} },
    { label: 'Controllers back', headset: { controllers: true }, question: 'Controllers are on again. Are the rays and models back?', choices: ['Back','Not back','Could not tell'], display:{question:'Are the controller rays and models back?', settings:dialogSettings(['Input','Hands and Controllers'])} },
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
      // The reading is what the page showed while the question was open, when the wearer does what it asks. The answer is
      // in the report already, and one the person typed stays out of the log.
      const seen = await askWhileReading(() => ask(question, choices, stop.noFrame && display ? {question:display.question} : display), read, sleep);
      delete seen.answer;
      record({ lane, mode, document, label, ...(headset ? { live: headset } : {}), ...seen, ...(stop.moved() ? { movedOn: true } : {}) });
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
    away.length ? `Dot ${Math.max(...away)} mm from the ray's tip.` : ''].filter(Boolean);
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
    lines.push(`  ${row.label}: ${counts}, ${w.diagnostics ? `page models ${w.models.join(', ')}, model ${w.loads.join(', ')}, dot ${w.hit ? 'on a control' : 'on no control'}${w.dotToAimMm ? ` ${millimetres(w.dotToAimMm)} from aim` : ''}${tipGap(w.dotToTipMm?.[1])}` : 'no fresh controller diagnostic'}`);
  }
  return lines;
}
