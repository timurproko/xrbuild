import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface BrowserNavigationState {
  path: string;
  allowsPending: boolean;
  phase: 'mark previous document' | 'Page.navigate' | 'wait for readiness' | 'ready';
}

type DiagnosticRequest = (method: string, params: object, timeoutMs: number) => Promise<any>;

// Collect structural state, not the document, URL query, storage, or field values.
const snapshotExpression = `(() => {
  const select = selector => document.querySelector(selector);
  const state = node => node && ({
    tag: node.localName, id: node.id || null, role: node.getAttribute('role'),
    key: node.dataset.surface ?? node.dataset.choice ?? node.dataset.tab ?? node.dataset.view ?? null,
    selected: node.getAttribute('aria-selected'), pressed: node.getAttribute('aria-pressed'),
    checked: node.getAttribute('aria-checked'), disabled: node.matches(':disabled,[aria-disabled="true"]'), hidden: node.hidden,
  });
  const layout = node => {
    const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
    return { ...state(node), left: rect.left, width: rect.width, height: rect.height, scrollHeight: node.scrollHeight,
      heightAnimating: node.hasAttribute('data-xrb-height-animating'),
      transition: style.transitionProperty, duration: style.transitionDuration };
  };
  return {
    path: location.pathname,
    readiness: {
      document: document.readyState, visibility: document.visibilityState, fonts: document.fonts.status,
      previousDocument: window.__fixturePreviousDocument === true,
      workspacePending: !!document.body?.classList.contains('workspace-pending'),
      pagePending: !!select('[data-page-pending]'), shellPending: !!select('[data-page-shell-pending]'),
      loadingImages: Array.from(document.images).filter(image => !image.complete).length,
      projectsRendered: !!select('#projects .proj'), settingsRendered: !!select('#component-settings'),
    },
    selection: {
      project: select('#projects .proj.selected')?.dataset.id ?? null,
      focus: state(document.activeElement),
      controls: [...document.querySelectorAll('[role="tab"][aria-selected="true"], [data-choice][aria-pressed="true"], #run-dock button:not([data-run-pause]), [data-settings-key="debug"] [role="switch"]')].slice(0, 24).map(state),
      debugCards: document.querySelectorAll('#run-debug .app-debug-card').length,
    },
    transitions: {
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      layout: [...document.querySelectorAll('.project-workflow-tabs, .xrb-tab-indicator, .hands-panel, #debug-sidebar, [data-xrb-height-animating]')].slice(0, 24).map(layout),
      animations: document.getAnimations().slice(0, 24).map(animation => ({
        target: animation.effect?.target instanceof Element ? state(animation.effect.target) : null,
        property: animation.transitionProperty ?? animation.animationName ?? null,
        playState: animation.playState, pending: animation.pending,
        progress: animation.effect?.getComputedTiming().progress ?? null,
      })),
    },
  };
})()`;

export async function collectBrowserFailure(root: string, request: DiagnosticRequest | undefined, navigation: BrowserNavigationState | undefined) {
  // These deadlines are independent of the test; capture starts only after the original failure.
  const budgetMs = 1500;
  const [snapshot, screenshot] = await Promise.allSettled([
    request?.('Runtime.evaluate', { expression: snapshotExpression, returnByValue: true }, budgetMs).then(reply => {
      if (reply.exceptionDetails || !reply.result?.value) throw new Error('Page state unavailable');
      return reply.result.value;
    }),
    request?.('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, budgetMs).then(reply => {
      if (typeof reply.data !== 'string' || !reply.data) throw new Error('Screenshot unavailable');
      return Buffer.from(reply.data, 'base64');
    }),
  ]);
  const folder = path.join(root, `browser-${randomUUID()}`);
  await mkdir(folder, { recursive: true });
  let image: string | null = null;
  let imageError = screenshot.status === 'rejected' ? String(screenshot.reason) : request ? null : 'No open browser target';
  if (screenshot.status === 'fulfilled' && screenshot.value) {
    try {
      await writeFile(path.join(folder, 'viewport.png'), screenshot.value);
      image = 'viewport.png';
    } catch (error) { imageError = String(error); }
  }
  await writeFile(path.join(folder, 'state.json'), JSON.stringify({
    testFile: process.argv[1] ? path.relative(process.cwd(), process.argv[1]) : null,
    navigation: navigation ?? null,
    page: snapshot.status === 'fulfilled' ? snapshot.value ?? null : null,
    screenshot: image,
    captureErrors: {
      page: snapshot.status === 'rejected' ? String(snapshot.reason) : request ? null : 'No open browser target',
      screenshot: imageError,
    },
  }, null, 2));
  console.error(`[browser-fixture] Failure diagnostics: ${path.basename(folder)}/state.json${image ? ' and viewport.png' : ''}`);
}
