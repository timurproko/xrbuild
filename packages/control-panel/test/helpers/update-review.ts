// In-page script: waits for the Update review to offer its primary Update, then presses it.
export const PRESS_REVIEW_UPDATE = `new Promise((resolve, reject) => {
  const stop = Date.now() + 90000;
  const tick = () => {
    const button = document.querySelector('[data-ds-rebuild-update]:not([hidden]):not([disabled])');
    if (button) { button.click(); resolve(true); return; }
    if (Date.now() > stop) { reject(new Error('The review never offered Update')); return; }
    setTimeout(tick, 50);
  };
  tick();
})`;
