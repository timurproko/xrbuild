// Intent (the APPLICATION card's tabs: General, Sound, UI Kit): an app's own settings are grouped into tabs by the
// sections its app.json declares, the rest stay in General, and a section that names nothing it declares is refused by
// field. Sections and library headings marked `subtab` are small tabs inside their tab. Pure: no DOM, server or IO.
import assert from 'node:assert/strict';
import test from 'node:test';
import { appSettingSectionErrors, appSettingTabs } from '../ui/shared/models/app-setting-sections.ts';
import { librarySubtabs, ownerDot, shownSubtab, subtabDot } from '../ui/shared/models/app-subtabs.ts';
import { validateManifest } from '../src/projects.ts';

// A sample app's declaration: two choices, a link, then its sound settings.
const settings = [
  { id: 'layout', label: 'Layout', type: 'enum', choices: [{ id: 'left', label: 'Left hand' }, { id: 'right', label: 'Right hand' }], default: 'left' },
  { id: 'lighting', label: 'Lighting', type: 'enum', choices: [{ id: 'amber', label: 'Amber bay' }, { id: 'north', label: 'North light' }], default: 'amber' },
  { id: 'learnMoreUrl', label: 'Learn more URL', type: 'text', format: 'url', maxLength: 128, default: 'https://example.com' },
  { id: 'masterVolume', label: 'Master volume', type: 'number', min: 0, max: 100, step: 1, control: 'slider', unit: '%', default: 60 },
  { id: 'soundEffects', label: 'Sound effects', type: 'toggle', default: true },
  { id: 'music', label: 'Music', type: 'toggle', default: true },
];
const ids = settings.map(s => s.id);
const sound = { label: 'Sound', settings: ['masterVolume', 'soundEffects', 'music'] };
const tabs = (sections: unknown) => appSettingTabs(settings, sections).map(tab => [tab.key, tab.title, tab.settings.map(s => s.id)]);

test('settings no section names stay in General, first; each section follows with its settings in its own order', () => {
  assert.deepEqual(tabs([sound]), [['general', 'General', ['layout', 'lighting', 'learnMoreUrl']], ['own-sound', 'Sound', ['masterVolume', 'soundEffects', 'music']]]);
  assert.deepEqual(tabs([{ label: 'Sound', settings: ['music', 'masterVolume'] }]).at(-1), ['own-sound', 'Sound', ['music', 'masterVolume']]);
  assert.deepEqual(tabs(undefined), [['general', 'General', ids]], 'an app without sections has one General tab');
  assert.deepEqual(tabs([{ label: 'All', settings: ids }]), [['own-all', 'All', ids]], 'General is left out when every setting has a section');
});

test('sections that do not validate are ignored, so every setting still shows in General', () => {
  assert.deepEqual(tabs([{ label: 'Sound', settings: ['volume'] }]), [['general', 'General', ids]]);
});

test('a section must name declared settings, each once, under a plain label of its own', () => {
  const errors = (value: unknown) => appSettingSectionErrors(value, ids).map(e => `${e.field}: ${e.message}`);
  assert.deepEqual(errors([sound]), []);
  assert.deepEqual(errors(undefined), []);
  assert.deepEqual(errors({ label: 'Sound' }), ['appSettingSections: Declare at most 8 app setting sections in an array']);
  assert.deepEqual(errors(Array.from({ length: 9 }, (_, i) => ({ label: `Part ${i}`, settings: [ids[i % ids.length]] }))), ['appSettingSections: Declare at most 8 app setting sections in an array']);
  assert.deepEqual(errors([{ label: 'Sound', settings: ['volume'] }]), ['appSettingSections.0.settings.0: Name an app setting this app declares']);
  assert.deepEqual(errors([sound, { label: 'Music', settings: ['music'] }]), ['appSettingSections.1.settings.0: Put each app setting in one section only']);
  assert.deepEqual(errors([sound, { label: ' sound ', settings: ['layout'] }]), ['appSettingSections.1.label: Use a label no other section has']);
  assert.deepEqual(errors([{ label: 'General', settings: ['layout'] }]), ['appSettingSections.0.label: General holds the settings no section names: use another label']);
  assert.deepEqual(errors([{ label: '', settings: ['layout'] }]), ['appSettingSections.0.label: Use a plain-text label of 1 to 32 characters']);
  assert.deepEqual(errors([{ label: 'Sound', settings: [] }]), ['appSettingSections.0.settings: List the IDs of one or more app settings']);
  assert.deepEqual(errors([{ ...sound, icon: 'speaker' }]), ['appSettingSections.0.icon: Use only label, settings and subtab in a section']);
});

// Intent (small tabs, as Controller's Left and Right): sections marked `subtab` become small tabs of the App tab, after
// General; the other sections stay tabs of their own. Apps that mark none keep their tabs as before.
test('sections marked subtab are small tabs of the first tab, after General; the others stay tabs of their own', () => {
  const audio = { label: 'Audio', settings: ['masterVolume', 'soundEffects'], subtab: true };
  const shape = (sections: unknown) => appSettingTabs(settings, sections).map(tab => [tab.key, tab.title, tab.settings.map(s => s.id), tab.subtabs?.map(sub => [sub.key, sub.title, sub.settings.map(s => s.id)])]);
  assert.deepEqual(shape([audio, { label: 'Music', settings: ['music'] }]), [
    ['general', 'General', [], [['general', 'General', ['layout', 'lighting', 'learnMoreUrl']], ['own-audio', 'Audio', ['masterVolume', 'soundEffects']]]],
    ['own-music', 'Music', ['music'], undefined],
  ]);
  assert.deepEqual(shape([{ ...audio, settings: ids }]), [['general', 'General', [], [['own-audio', 'Audio', ids]]]], 'General is left out when every setting has a section');
  assert.deepEqual(shape([sound]), [['general', 'General', ['layout', 'lighting', 'learnMoreUrl'], undefined], ['own-sound', 'Sound', ['masterVolume', 'soundEffects', 'music'], undefined]], 'without subtab nothing changes');
});

test('a section takes subtab only as true', () => {
  const errors = (value: unknown) => appSettingSectionErrors(value, ids).map(e => `${e.field}: ${e.message}`);
  assert.deepEqual(errors([{ ...sound, subtab: true }]), []);
  assert.deepEqual(errors([{ ...sound, subtab: false }]), ['appSettingSections.0.subtab: Set subtab to true, or leave it out']);
  assert.deepEqual(errors([{ ...sound, subtab: 'yes' }]), ['appSettingSections.0.subtab: Set subtab to true, or leave it out']);
  assert.deepEqual(validateManifest({ name: 'Sample', kind: 'app', appSettings: settings, appSettingSections: [{ ...sound, subtab: 1 }] }, process.cwd()),
    [{ field: 'appSettingSections.0.subtab', message: 'Set subtab to true, or leave it out' }]);
});

// A library's headings marked `subtab` split its fields: those before the first stay above the small tabs, each such heading
// holds the fields after it up to the next, and plain headings stay sub-headings inside. A dot says what needs a look.
test('a library splits at its subtab headings, and a small tab and its section show a dot for an error or a missing microphone', () => {
  const heading = (name: string, label: string, subtab?: boolean) => ({ kind: 'heading', label, name: `componentSettings.bundled:voice.${name}`, ...(subtab ? { subtab } : {}) });
  const field = (name: string, extra = {}) => ({ kind: 'boolean', label: name, name: `componentSettings.bundled:voice.${name}`, error: null, ...extra });
  const microphone = { kind: 'select', name: 'componentSettings.bundled:voice.microphone', select: { error: null }, warning: 'The chosen microphone is not connected' };
  const split = librarySubtabs([field('enabled'), heading('general', 'General', true), field('quiet'), heading('understanding', 'Understanding'), field('languages'),
    heading('audio', 'Audio', true), microphone, field('echo')]);
  const names = (fields: Array<{ name?: string }>) => fields.map(f => f.name!.split('.').pop());
  assert.deepEqual(names(split.pinned), ['enabled']);
  assert.deepEqual(split.subtabs.map(tab => [tab.key, tab.title, names(tab.fields)]), [['general', 'General', ['quiet', 'understanding', 'languages']], ['audio', 'Audio', ['microphone', 'echo']]]);
  assert.deepEqual(split.subtabs.map(tab => subtabDot(tab.fields)), [null, { dot: 'warning', dotLabel: 'The chosen microphone is not connected' }]);
  assert.deepEqual(ownerDot(split.subtabs), { dot: 'warning', dotLabel: 'Audio: The chosen microphone is not connected' });
  assert.deepEqual(subtabDot([field('quiet', { error: 'Choose on or off' })]), { dot: 'warning', dotLabel: 'Choose on or off' });
  const plain = [field('quiet'), heading('understanding', 'Understanding')];
  assert.deepEqual(librarySubtabs(plain), { pinned: plain, subtabs: [] }, 'without subtab headings every field stays where it was');
  assert.equal(ownerDot([]), null);
});

test('a strip shows the small tab this browser kept while it is there, else the first', () => {
  assert.equal(shownSubtab(['general', 'audio'], 'audio'), 'audio');
  assert.equal(shownSubtab(['general', 'audio'], 'gone'), 'general');
  assert.equal(shownSubtab(['general', 'audio'], null), 'general');
});

test('the panel refuses an app.json whose sections name a setting it does not declare', () => {
  const manifest = { name: 'Sample', kind: 'app', appSettings: settings };
  assert.deepEqual(validateManifest({ ...manifest, appSettingSections: [sound] }, process.cwd()), []);
  assert.deepEqual(validateManifest({ ...manifest, appSettingSections: [{ label: 'Sound', settings: ['volume'] }] }, process.cwd()),
    [{ field: 'appSettingSections.0.settings.0', message: 'Name an app setting this app declares' }]);
});
