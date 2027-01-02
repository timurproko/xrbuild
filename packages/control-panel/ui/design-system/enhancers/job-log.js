// The Jobs list and progress dialogs share one clipboard interaction and log source.
import { iconSvg } from '../design-system.js';
import { sameJobInstance } from '../../shared/models/job-instance.ts';

/**
 * A job log that keeps all its lines and follows new output only while it is scrolled to its end. Scrolled up, an arrow
 * at its bottom says the log goes on below; pressing it jumps to the latest line and following resumes. One controller
 * per log element: `show(text)` replaces the text, `toEnd()` jumps to the end (a new job in the same log).
 */
// One controller per element, kept here rather than as a member of the element: the packaged setup view bundles this
// file, and a member named with the build tool's short name is a build-tool marker in every package.
const followedLogs = new WeakMap();
export function followLog(pre) {
  const followed = followedLogs.get(pre);
  if (followed) return followed;
  const doc = pre.ownerDocument, host = pre.parentElement;
  const jump = doc.createElement('button');
  jump.type = 'button'; jump.className = 'ds-icon-button ds-log-jump'; jump.hidden = true;
  jump.setAttribute('aria-label', 'Jump to the latest output'); jump.dataset.tooltip = 'Latest output';
  jump.innerHTML = iconSvg('arrow-down');
  host.append(jump);
  // Whether the log follows its output is remembered, not measured: a log in a closed card or a hidden console has no
  // height, and it must still open at its latest line. Only the person scrolling up stops following.
  let following = true;
  const shown = () => pre.clientHeight > 0;
  const atEnd = () => pre.scrollHeight - pre.clientHeight - pre.scrollTop <= 8;
  const sync = () => { jump.hidden = pre.hidden || !shown() || following; };
  const follow = () => { if (following && shown()) pre.scrollTop = pre.scrollHeight; sync(); };
  const toEnd = () => { following = true; follow(); };
  pre.addEventListener('scroll', () => { if (shown()) following = atEnd(); sync(); }, { passive: true });
  // Opening the card, the console or the dialog gives the log its height: it shows the latest output then.
  if (typeof ResizeObserver === 'function') new ResizeObserver(follow).observe(pre);
  jump.addEventListener('click', () => { toEnd(); pre.focus?.({ preventScroll: true }); });
  // However its owner writes the text (show() or textContent), new output is followed while the log is at its end.
  const view = doc.defaultView;
  if (typeof view?.MutationObserver === 'function') new view.MutationObserver(follow).observe(pre, { childList: true, characterData: true, subtree: true });
  const show = (text) => {
    if (pre.textContent !== text) pre.textContent = text;
    follow();
  };
  const controller = { show, toEnd, sync };
  followedLogs.set(pre, controller);
  return controller;
}

const FOLLOWED_LOG = '.ds-copy-block > pre.log';
/**
 * Every log in a copy block, on the page now or added later, follows its output as one component: it keeps all its
 * lines, opens at the latest one, and scrolled up offers the arrow back. Returns the stop.
 */
export function installLogFollowing(root = globalThis.document) {
  const attach = (node) => {
    if (node.nodeType !== 1) return;
    if (node.matches(FOLLOWED_LOG)) followLog(node);
    node.querySelectorAll(FOLLOWED_LOG).forEach((pre) => followLog(pre));
  };
  attach(root.documentElement ?? root);
  const view = (root.ownerDocument ?? root).defaultView;
  if (typeof view?.MutationObserver !== 'function') return () => {};
  const observer = new view.MutationObserver((records) => { for (const record of records) record.addedNodes.forEach(attach); });
  observer.observe(root.documentElement ?? root, { childList: true, subtree: true });
  return () => observer.disconnect();
}
export async function readJobLog(origin, job, fallback = '') {
  if (!Number.isSafeInteger(job?.id) || job.id < 1) return job?.lines?.length ? job.lines.join('\n') : fallback;
  const response = await fetch(new URL(`/api/jobs/${job.id}`, origin), {cache: 'no-store'});
  if (!response.ok) throw new Error('Could not read the complete job log.');
  const current = await response.json();
  if (!sameJobInstance(job, current)) {
    if (job.lines?.length) return job.lines.join('\n');
    throw new Error('This job log is from a previous panel session.');
  }
  return current.lines?.length ? current.lines.join('\n') : fallback;
}
const pillPlaces = new WeakMap();
/**
 * Puts an action pill 6 px before its button, centred on the button's row, then runs `after`, a caller's own adjustment.
 * It is placed in pixels from its host, so a window resize that moves the button along the row would leave it behind:
 * while it shows, each size change of the host places it again and runs `after` again.
 */
export function positionActionPill(button, pill, after) {
  const host = button.parentElement;
  host.classList.add('ds-action-pill-host'); pill.classList.add('ds-action-pill');
  const place = () => {
    if (!button.isConnected) return;
    const box = button.getBoundingClientRect(), parent = host.getBoundingClientRect();
    pill.style.left = `${box.left - parent.left - 6}px`; pill.style.top = `${box.top - parent.top + box.height / 2}px`;
    after?.(pill);
  };
  place();
  const Observer = host.ownerDocument.defaultView?.ResizeObserver;
  if (!pillPlaces.has(pill) && Observer) new Observer(() => { if (pill.classList.contains('is-shown')) pillPlaces.get(pill)(); }).observe(host);
  pillPlaces.set(pill, place);
}
const copyTimers = new WeakMap();
/**
 * The one copy confirmation for every copy block (job logs, error details, setup output, examples): a small grey
 * "Copied" status pill, like Hands' Ready label, just before the copy icon; "Copy failed" in the error tone. It is a
 * polite live region, so screen readers hear it too, and fades out after a moment.
 */
export function showCopyStatus(button, ok = true, after) {
  const block = button.closest('.ds-copy-block') ?? button.parentElement;
  let pill = block.querySelector(':scope > .ds-copy-pill');
  if (!pill) {
    pill = button.ownerDocument.createElement('span');
    pill.className = 'state neutral ds-copy-pill';
    pill.setAttribute('role', 'status'); pill.setAttribute('aria-live', 'polite');
    block.insertBefore(pill, button);
  }
  pill.textContent = ok ? 'Copied' : 'Copy failed';
  pill.classList.toggle('neutral', ok); pill.classList.toggle('err', !ok);
  // Placed once its words are in, so `after` measures the pill as it will show.
  if (!block.classList.contains('ds-copy-block')) positionActionPill(button, pill, after);
  pill.classList.add('is-shown');
  clearTimeout(copyTimers.get(block));
  copyTimers.set(block, setTimeout(() => pill.classList.remove('is-shown'), 1800));
}
/** Copies text to the clipboard and confirms it with the shared status pill. */
export async function copyWithStatus(button, read) {
  try {
    const text = await read();
    await button.ownerDocument.defaultView.navigator.clipboard.writeText(text);
    showCopyStatus(button, true); return true;
  } catch { showCopyStatus(button, false); return false; }
}
/** The click handler of a job log's copy button: copies what `read` returns and confirms it with the shared status pill. */
export function jobLogCopyHandler(button, read) {
  return async event => {
    event.preventDefault();
    button.disabled = true;
    try { await copyWithStatus(button, read); } finally { button.disabled = false; }
  };
}
export function installJobLogCopy(button, read) {
  const copy = jobLogCopyHandler(button, read);
  button.addEventListener('click', copy);
  return () => {button.removeEventListener('click', copy);};
}
