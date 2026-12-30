import { runEntryFor } from '../../../shared/models/run-model.ts';
import { runPlatformOn } from '../../../shared/models/portable-run-adapter.ts';
import { platformChoiceOf } from '../../../shared/models/platform-choice.ts';
import { mountRunPresets } from '../run-presets.js';
import { settingsOfShownTab, report } from '../api.js';
import { projectById, projectRunning, runProject } from '../detail.js';
import { panelRunRegistry } from './run-fields.js';
import { settingsView } from '../run-params.js';

/**
 * Whether the fields Run shows are the saved Run settings of Desktop, Browser or Headset. A platform a plugin declares with
 * its own fields keeps those in the app's manifest, and has no Run presets.
 */
export function sharedRun(p) {
  const entry = runEntryFor(panelRunRegistry(), p.manifest);
  return !!entry && (entry.runPlatform.startsWith('core:') || !!runPlatformOn(platformChoiceOf(p.manifest), 'build'));
}

// Run presets: each platform's named values, kept by the panel. Applying one copies its values to the app; only Save preset
// writes one. Run, Build and Publish use the values the app shows.
export let runPresetMenu = null, runPresetSlot = null, runPresetFor = null;

/**
 * The one Run presets icon sits in lower Settings' header, before its chevron, on every workflow tab; one menu per app.
 * `slot` is the card's own span (null where the app has no shared Run settings); the menu is mounted into it again whenever
 * the card made a new one.
 */
export function syncRunPresets(slot) {
  const p = settingsView.rp;
  if (!slot || !p) { runPresetMenu?.close(); return; }
  if (runPresetFor !== p.id || runPresetSlot !== slot) {
    runPresetMenu?.dispose(); runPresetFor = p.id; runPresetSlot = slot;
    runPresetMenu = mountRunPresets(slot, runPresetOptions(p.id));
  } else runPresetMenu.refresh();
}

/**
 * The menu's own element, which outlives the card's redraws: a redraw makes a new heading, and a menu mounted afresh
 * in it would read the presets again, whose load redraws the card once more.
 */
let presetsSlotElement = null;

export function presetsSlot() {
  if (!presetsSlotElement) {
    presetsSlotElement = Object.assign(document.createElement('span'), { className: 'run-presets run-presets-menu' });
    presetsSlotElement.setAttribute('data-run-presets', ''); presetsSlotElement.setAttribute('data-react-island', '');
  }
  return presetsSlotElement;
}

/** What every Run presets menu of one app reads and writes; `after` runs once a change landed. */
export const runPresetOptions = (projectId, after = () => {}) => ({ projectId, settings: settingsOfShownTab, onError: report, after,
  locked: () => { const p = projectById(projectId); return !!p && projectRunning(p); },
  // The Run platform the page shows, which names the menu until the first read answers.
  domain: () => { const p = projectById(projectId); return p ? runProject(p).manifest.domain ?? '' : undefined; },
  platform: () => { const p = projectById(projectId); return (p && runEntryFor(panelRunRegistry(), runProject(p).manifest)?.ownerKey) ?? null; } });
