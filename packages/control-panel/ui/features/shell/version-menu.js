import { menuKeyboard } from './navigation.js';
import { bumpPackageVersion } from '../../shared/models/package-version.js';
import { mountVersionMenu, updateVersionMenu } from '../apps/page-menus.tsx';

export function createVersionMenu(menu, { closeMenu, placeMenu, selectedId }) {
  let target = { input: null, commit: 'input', selector: '', projectId: null };
  /** The field the open menu acts on: a redraw while it is open remakes the field, so the one drawn now, found by its name. */
  function targetInput() {
    const { input, selector, projectId } = target;
    if (input?.isConnected) return input;
    return selector && selectedId() === projectId ? document.querySelector(selector) : null;
  }
  function open(input, commit, at) {
    if (!input || !bumpPackageVersion(input.value, 'patch')) return false;
    updateVersionMenu({
      patch: bumpPackageVersion(input.value, 'patch') ?? '',
      minor: bumpPackageVersion(input.value, 'minor') ?? '',
      major: bumpPackageVersion(input.value, 'major') ?? '',
    });
    closeMenu();
    target = { input, commit, selector: input.id ? `#${CSS.escape(input.id)}` : `#detail [name="${CSS.escape(input.name)}"]`, projectId: selectedId() };
    placeMenu(menu, at.x, at.y);
    return true;
  }
  mountVersionMenu(menu, (kind) => {
    const { commit } = target, input = targetInput();
    const version = input?.isConnected && bumpPackageVersion(input.value, kind);
    closeMenu();
    if (!version) return;
    input.value = version;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (commit === 'change') input.dispatchEvent(new Event('change', { bubbles: true }));
    input.focus();
  });
  menu.addEventListener('keydown', (event) => menuKeyboard(event, menu, () => { closeMenu(); targetInput()?.focus(); }));
  return function wireVersionField(input) {
    if (!input) return;
    input.addEventListener('mousedown', (event) => { if (event.button === 2) event.preventDefault(); });
    input.addEventListener('contextmenu', (event) => {
      if (open(input, 'change', { x: event.clientX, y: event.clientY })) event.preventDefault();
    });
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } });
  };
}
