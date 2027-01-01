// Local-host adapter. A trusted dialog host supplies bridge; app pages receive no such bridge.
import { openSetupView } from '../hands/mesh-setup-view.js';
import { setupHelpLink } from '../../shared/models/setup-help.ts';
import { installedItem } from '../../shared/models/install-window.ts';
const plain = (value, max) => typeof value === 'string' && value.trim() && value.length <= max && !/[\x00-\x1f\x7f<>]/.test(value);
const only = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(k => keys.includes(k));
const failure = () => { throw new Error('Invalid local prerequisite response'); };
export function packagedSetupAdapter(prerequisite, bridge) {
  const t = prerequisite?.texts, accept = prerequisite?.accept;
  if (!only(t, ['title', 'status', 'fileLabel', 'chooseLabel']) || !plain(t.title, 80) || !plain(t.status, 240) || !plain(t.fileLabel, 160) || !plain(t.chooseLabel, 80)
    || !Array.isArray(accept) || !accept.length || accept.length > 8 || accept.some(e => !/^\.[a-z0-9]{1,16}$/.test(e))) failure();
  const texts = { ...t }, filter = accept.join(','), helpLink = setupHelpLink(prerequisite.helpLink), item = installedItem(texts.title) || 'Prerequisites';
  return {
    title: texts.title, initialMessage: texts.status, initialOutput: texts.status, chooseLabel: texts.chooseLabel, hideFileOnDone: true, canCancel: false,
    async plan() { return { message: texts.status, output: texts.status, input: { label: texts.fileLabel, accept: filter, ...(helpLink ? { helpLink } : {}) } }; },
    async openHelp() {
      if (!helpLink || typeof bridge.openHelp !== 'function') failure();
      await bridge.openHelp();
    },
    async choose() {
      const file = await bridge.choose();
      if (file === null) return null;
      if (!only(file, ['token', 'name', 'size']) || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(file.token)
        || !plain(file.name, 240) || /[\\/]/.test(file.name) || !Number.isSafeInteger(file.size) || file.size < 0) failure();
      return { ...file };
    },
    async install(file, update) {
      if (!file?.token) failure();
      // The host always runs these three stages in this order: the title counts them, (2/3), and never goes back.
      const stages = ['checking', 'converting', 'validating']; let reached = 0;
      const result = await bridge.install(file.token, value => {
        if (!only(value, ['step', 'percent']) || !['checking', 'converting', 'validating'].includes(value.step)
          || value.percent !== undefined && (!Number.isInteger(value.percent) || value.percent < 0 || value.percent > 100)) failure();
        const step = { checking: 'Checking prerequisites…', converting: 'Installing prerequisites…', validating: 'Checking installed files…' }[value.step];
        reached = Math.max(reached, stages.indexOf(value.step) + 1);
        // Under the Installing title the line names the item and its stage; the log keeps the longer words.
        update({ message: `${item}: ${value.step}…`, output: step, progress: { at: reached, total: stages.length } });
      });
      // This is the host's normalized result AFTER a fresh store check, not converter exit success.
      if (!only(result, ['state']) || !['available', 'cancelled', 'failed'].includes(result.state)) failure();
      if (result.state === 'available') return { done: true, message: 'Prerequisites are ready.' };
      // The title already says Install failed or Install cancelled; the log keeps the whole sentence.
      const output = `${result.state === 'cancelled' ? 'Install cancelled.' : 'Install failed.'} Choose a file and try again.`;
      return { done: false, retry: true, cancelled: result.state === 'cancelled', message: 'Choose a file and try again.', output };
    },
    cancel: () => bridge.cancel(),
    hide: state => bridge.hide(state),
    error: () => ({ retry: true, message: 'Prerequisite setup could not finish.', output: 'Choose a file and try again.' }),
  };
}
export function openPackagedSetup({ prerequisite, bridge, document }) {
  return openSetupView({ adapter: packagedSetupAdapter(prerequisite, bridge), document });
}
