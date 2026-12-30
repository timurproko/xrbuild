// Build's package mode, the dropdown pill opposite the platform buttons on every platform that offers the choice:
// Embedded (carries the built app) or Published (opens the app's published address).

/** The dropdown's button, or null where Build offers no choice. */
export const PACKAGE_MODE = `document.querySelector('button#act-embed')`;

/** The mode the dropdown shows: 'Embedded', 'Published', or null without the dropdown. */
export const PACKAGE_MODE_LABEL = `(${PACKAGE_MODE}?.querySelector('.ds-option-label')?.textContent ?? null)`;

/** The dropdown takes a choice: it is shown and not saving the last one. */
export const PACKAGE_MODE_READY = `(!!${PACKAGE_MODE} && !${PACKAGE_MODE}.disabled)`;

/** The dropdown is saving its choice: busy, with its spinner. */
export const PACKAGE_MODE_BUSY = `(${PACKAGE_MODE}?.closest('.dropdown')?.getAttribute('aria-busy') === 'true')`;

/**
 * Opens the dropdown and picks `label`, as a person does: a press on the pill, then on the option in its list. Resolves
 * with the options the list offered, each with whether it was the selected one.
 */
export const choosePackageMode = (evaluate: (expression: string) => Promise<any>, label: 'Embedded' | 'Published') => evaluate(`(async () => {
  const button = ${PACKAGE_MODE};
  if (!button || button.disabled) throw new Error('the package mode dropdown takes no choice');
  button.click();
  for (let i = 0; i < 100; i++) {
    const list = [...document.querySelectorAll('.dropdown-list')].find(candidate => candidate.getClientRects().length && candidate.querySelector('[role="option"]'));
    const options = list ? [...list.querySelectorAll('[role="option"]')] : [];
    const option = options.find(candidate => candidate.textContent.trim() === ${JSON.stringify(label)});
    if (option) { const offered = options.map(candidate => [candidate.textContent.trim(), candidate.getAttribute('aria-selected')]); option.click(); return offered; }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('the package mode list did not open');
})()`);
