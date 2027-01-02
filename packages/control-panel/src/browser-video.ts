import type { Readable, Writable } from 'node:stream';
import { CdpPipe } from './cdp-pipe.ts';

export interface OwnedPreview {
  pipe: CdpPipe;
  targetId: string;
  sessionId: string;
  url: string;
}

/** Creates the preview on the browser's private pipe and retains the returned target, never a later page search. */
export async function bindPreview(toBrowser: Writable, fromBrowser: Readable, url: string): Promise<OwnedPreview> {
  const pipe = new CdpPipe(toBrowser, fromBrowser);
  const { targetInfos } = await pipe.send<{ targetInfos: { targetId: string; type: string; url: string }[] }>('Target.getTargets');
  const pages = targetInfos.filter(target => target.type === 'page');
  if (pages.length !== 1 || pages[0].url !== 'about:blank') throw new Error('The preview browser did not open its own blank page.');
  const { targetId } = await pipe.send<{ targetId: string }>('Target.createTarget', { url });
  const { sessionId } = await pipe.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
  await pipe.send('Page.enable', {}, sessionId);
  await pipe.send('Target.closeTarget', { targetId: pages[0].targetId });
  return { pipe, targetId, sessionId, url };
}

import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import { once } from 'node:events';
import { imageSize } from './screenshots.ts';
import type { HostClip, HostVideoStop } from './host-video.ts';
import type { VideoFormat } from './video-formats.ts';

const vint = (n: number): Buffer => {
  let length = 1;
  while (n >= 2 ** (7 * length) - 1) length++;
  const bytes = Buffer.alloc(length); let value = BigInt(n);
  for (let i = length - 1; i >= 0; i--) { bytes[i] = Number(value & 255n); value >>= 8n; }
  bytes[0] |= 1 << (8 - length);
  return bytes;
};
const element = (id: string, value: Buffer) => Buffer.concat([Buffer.from(id, 'hex'), vint(value.length), value]);
const integer = (n: number): Buffer => {
  const bytes: number[] = [];
  do { bytes.unshift(n % 256); n = Math.floor(n / 256); } while (n);
  return Buffer.from(bytes);
};
const entry = (id: string, n: number) => element(id, integer(n));
const text = (id: string, value: string) => element(id, Buffer.from(value));

function streamHeader(width: number, height: number): Buffer {
  const ebml = element('1a45dfa3', Buffer.concat([entry('4286', 1), entry('42f7', 1), entry('42f2', 4), entry('42f3', 8), text('4282', 'matroska'), entry('4287', 4), entry('4285', 2)]));
  const info = element('1549a966', Buffer.concat([entry('2ad7b1', 1_000_000), text('4d80', 'XR Build'), text('5741', 'XR Build')]));
  const video = element('e0', Buffer.concat([entry('b0', width), entry('ba', height)]));
  const tracks = element('1654ae6b', element('ae', Buffer.concat([entry('d7', 1), entry('73c5', 1), entry('83', 1), text('86', 'V_MJPEG'), video])));
  return Buffer.concat([ebml, Buffer.from('1853806701ffffffffffffff', 'hex'), info, tracks]);
}
function streamFrame(frame: Buffer, time: number): Buffer {
  return element('1f43b675', Buffer.concat([entry('e7', time), element('a3', Buffer.concat([Buffer.from([0x81, 0, 0, 0x80]), frame]))]));
}

interface FrameTree { frame: { id: string; loaderId: string; url: string; urlFragment?: string }; childFrames?: FrameTree[] }
const frameAddress = (frame: FrameTree['frame']) => frame.url + (frame.urlFragment ?? '');
export function sameFrameTree(a: FrameTree, b: FrameTree): boolean {
  const left = a.frame, right = b.frame;
  if (left.id !== right.id || left.loaderId !== right.loaderId || frameAddress(left) !== frameAddress(right)) return false;
  const children = a.childFrames ?? [], other = b.childFrames ?? [];
  return children.length === other.length && children.every(child => {
    const match = other.find(item => item.frame.id === child.frame.id);
    return !!match && sameFrameTree(child, match);
  });
}

interface LayoutReading { layout: string; full: boolean; changed: boolean }
export const WATCH_LAYOUT = `(() => {
  const canvases = [...document.querySelectorAll('canvas[data-preview-video-layout]')];
  if (canvases.length !== 1) return null;
  const canvas = canvases[0], state = { canvas, changed: false };
  const changed = records => { if (records.some(r => r.type === 'attributes' && (r.target === canvas || r.attributeName === 'data-preview-video-layout' && r.target.tagName === 'CANVAS') || r.type === 'childList' && ([...r.removedNodes].some(n => n === canvas || n.contains?.(canvas)) || [...r.addedNodes].some(n => n.matches?.('canvas[data-preview-video-layout]') || n.querySelector?.('canvas[data-preview-video-layout]'))))) state.changed = true; };
  const observer = new MutationObserver(changed);
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-preview-video-layout', 'style', 'class', 'width', 'height'] });
  globalThis.__xrbVideoWatch = { state, observer, changed };
  return true;
})()`;
export const READ_LAYOUT = `(() => {
  const watch = globalThis.__xrbVideoWatch; if (!watch) return null;
  watch.changed(watch.observer.takeRecords());
  const canvas = watch.state.canvas, r = canvas.getBoundingClientRect();
  return { layout: canvas.dataset.previewVideoLayout, changed: watch.state.changed || !canvas.isConnected,
    full: Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.right - innerWidth) <= 1 && Math.abs(r.bottom - innerHeight) <= 1 };
})()`;
const FULL_FRAME = `(() => { const frames = [...document.querySelectorAll('iframe')]; if (frames.length !== 1) return false;
  const r = frames[0].getBoundingClientRect(); return Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.right - innerWidth) <= 1 && Math.abs(r.bottom - innerHeight) <= 1; })()`;

async function verifyTarget(preview: OwnedPreview, address: string, current: () => boolean): Promise<FrameTree> {
  const [tree, target, targets] = await Promise.all([
    preview.pipe.send<{ frameTree: FrameTree }>('Page.getFrameTree', {}, preview.sessionId),
    preview.pipe.send<{ targetInfo: { targetId: string; type: string; url: string } }>('Target.getTargetInfo', { targetId: preview.targetId }),
    preview.pipe.send<{ targetInfos: { type: string }[] }>('Target.getTargets'),
  ]);
  if (target.targetInfo.targetId !== preview.targetId || target.targetInfo.type !== 'page' || target.targetInfo.url !== address
    || frameAddress(tree.frameTree.frame) !== address || !current() || targets.targetInfos.some(item => item.type === 'iframe'))
    throw new Error('The preview target or route could not be verified.');
  return tree.frameTree;
}

/** Read-only admission: an unknown or immersive layout is not offered as verified video. */
export async function checkBrowserVideoPreview(preview: OwnedPreview): Promise<void> {
  const tree = await verifyTarget(preview, preview.url, () => true), children = tree.childFrames ?? [];
  if (children.length > 1 || children[0]?.childFrames?.length) throw new Error('The preview layout cannot be verified.');
  const evaluate = async <T>(contextId: number, expression: string): Promise<T> => {
    const answer = await preview.pipe.send<{ result: { value?: T }; exceptionDetails?: unknown }>('Runtime.evaluate', { contextId, expression, returnByValue: true }, preview.sessionId);
    if (answer.exceptionDetails || answer.result.value === undefined) throw new Error('The preview layout cannot be verified.');
    return answer.result.value;
  };
  const context = async (frameId: string) => (await preview.pipe.send<{ executionContextId: number }>('Page.createIsolatedWorld', { frameId, worldName: 'xr-build-video-check' }, preview.sessionId)).executionContextId;
  let app = tree.frame;
  if (children.length) {
    const wrapper = new URL(preview.url);
    if (wrapper.pathname !== '/pages/fullscreen-preview.html' || new URL(wrapper.hash.slice(1)).href !== frameAddress(children[0].frame) || !await evaluate<boolean>(await context(tree.frame.id), FULL_FRAME))
      throw new Error('The preview app frame cannot be verified.');
    app = children[0].frame;
  }
  const appContext = await context(app.id);
  if (!await evaluate<boolean>(appContext, WATCH_LAYOUT)) throw new Error('The app does not report its video layout.');
  try {
    const layout = await evaluate<LayoutReading | null>(appContext, READ_LAYOUT);
    if (!layout || layout.changed || !['mono', 'stereo'].includes(layout.layout) || layout.layout === 'stereo' && !layout.full)
      throw new Error('The app cannot verify its video layout.');
    if (!sameFrameTree(tree, await verifyTarget(preview, preview.url, () => true))) throw new Error('The preview navigated or was replaced.');
  } finally {
    await preview.pipe.send('Runtime.evaluate', { contextId: appContext, expression: 'globalThis.__xrbVideoWatch?.observer.disconnect(); delete globalThis.__xrbVideoWatch' }, preview.sessionId, 1500).catch(() => {});
  }
}

export interface BrowserVideoOptions {
  preview: Promise<OwnedPreview>;
  file: string;
  fileId: string;
  format: VideoFormat;
  encoder: Promise<{ exe: string; vendor: number }> | { exe: string; vendor: number };
  spawnEncoder?: typeof spawn;
  /** The current run and its exact expected top-level address. */
  address(): string | null;
}

/** A live encoder behind the existing video service; only the panel writes the reserved file. */
export function startBrowserVideo(options: BrowserVideoOptions): HostClip {
  let resolveOpen!: (size: { width: number; height: number }) => void, rejectOpen!: (error: Error) => void;
  let resolveClose!: (answer: HostVideoStop) => void;
  const encoder = Promise.resolve(options.encoder); encoder.catch(() => {});
  const opened = new Promise<{ width: number; height: number }>((resolve, reject) => { resolveOpen = resolve; rejectOpen = reject; });
  opened.catch(() => {});
  const closed = new Promise<HostVideoStop>(resolve => { resolveClose = resolve; });
  let ended = false, stopping = false, reason: string | undefined, child: ChildProcess | undefined, unsubscribe = () => {};
  let stopInput: ((finish: boolean) => void) | undefined, dropped = 0;
  const stop = (why?: string) => {
    if (why) { reason ??= why; if (!ended) { ended = true; stopInput?.(false); } return; }
    if (ended || stopping) return;
    stopping = true;
    if (stopInput) stopInput(true); else ended = true;
  };

  void (async () => {
    let handle: Awaited<ReturnType<typeof fs.open>> | undefined, started = false;
    let cleanup = () => {}, clearLayout = async () => {}, output: ReturnType<NonNullable<typeof handle>['createWriteStream']> | undefined;
    let writerClosed = Promise.resolve(), outcome: HostVideoStop = { ok: false };
    try {
      const preview = await options.preview, address = options.address();
      if (!address || address !== preview.url) throw new Error('The preview is no longer owned by this run.');
      const before = await fs.lstat(options.file);
      if (!before.isFile()) throw new Error('The reserved video is not a regular file.');
      handle = await fs.open(options.file, 'r+');
      const stats = await handle.stat({ bigint: true });
      if (`${stats.dev}:${stats.ino}` !== options.fileId || stats.size !== 0n) throw new Error('The reserved video was replaced.');
      const proof = () => verifyTarget(preview, address, () => options.address() === address);
      const tree = await proof(), children = tree.childFrames ?? [];
      if (children.length > 1 || children[0]?.childFrames?.length) throw new Error('The preview layout cannot be verified.');
      const evaluate = async <T>(contextId: number, expression: string): Promise<T> => {
        const answer = await preview.pipe.send<{ result: { value?: T }; exceptionDetails?: unknown }>('Runtime.evaluate', { contextId, expression, returnByValue: true }, preview.sessionId);
        if (answer.exceptionDetails || answer.result.value === undefined) throw new Error('The preview layout cannot be verified.');
        return answer.result.value;
      };
      const context = async (frameId: string) => (await preview.pipe.send<{ executionContextId: number }>('Page.createIsolatedWorld', { frameId, worldName: 'xr-build-video' }, preview.sessionId)).executionContextId;
      let appFrame = tree.frame, wrapperContext: number | undefined;
      if (children.length) {
        const wrapper = new URL(address);
        wrapperContext = await context(tree.frame.id);
        if (wrapper.pathname !== '/pages/fullscreen-preview.html' || new URL(wrapper.hash.slice(1)).href !== frameAddress(children[0].frame) || !await evaluate<boolean>(wrapperContext, FULL_FRAME))
          throw new Error('The preview app frame cannot be verified.');
        appFrame = children[0].frame;
      }
      const appContext = await context(appFrame.id);
      if (!await evaluate<boolean>(appContext, WATCH_LAYOUT)) throw new Error('The app does not report its video layout.');
      clearLayout = async () => { await preview.pipe.send('Runtime.evaluate', { contextId: appContext, expression: 'globalThis.__xrbVideoWatch?.observer.disconnect(); delete globalThis.__xrbVideoWatch' }, preview.sessionId, 1500).catch(() => {}); };
      const readLayout = () => evaluate<LayoutReading | null>(appContext, READ_LAYOUT);
      const initialLayout = await readLayout();
      if (!initialLayout || initialLayout.changed || !['mono', 'stereo'].includes(initialLayout.layout) || initialLayout.layout === 'stereo' && !initialLayout.full)
        throw new Error('The app cannot verify its video layout.');
      const stereo = initialLayout.layout === 'stereo';
      const selectedEncoder = await encoder, vendor = selectedEncoder.vendor;
      const suffix = vendor === 0x10de ? 'nvenc' : vendor === 0x1002 ? 'amf' : vendor === 0x8086 ? '' : 'mf';
      if (!suffix || suffix === 'mf' && options.format === 'av1') throw new Error('No hardware encoder on this PC records that format.');
      if (ended) throw new Error(reason ?? 'The video was stopped before it started.');
      const queue: { data: Buffer; timestamp: number }[] = [];
      let base: number | undefined, lastTimestamp = -1, writing = false, inputEnded = false, firstSize: { width: number; height: number } | undefined;
      let outputDone: Promise<unknown> | undefined;
      let finishEncoder!: (code: number | null) => void;
      const encoded = new Promise<number | null>(resolve => { finishEncoder = resolve; });
      const drained = async () => { if (child?.stdin && !child.stdin.destroyed) await once(child.stdin, 'drain'); };
      const pump = async () => {
        if (writing) return;
        writing = true;
        try {
          while (queue.length) {
            const item = queue.shift()!;
            const current = await proof();
            if (ended && reason) break;
            if (!sameFrameTree(tree, current)) throw new Error('The preview navigated or was replaced.');
            const layout = await readLayout();
            if (!layout || layout.changed || layout.layout !== initialLayout.layout || stereo && (!layout.full || wrapperContext !== undefined && !await evaluate<boolean>(wrapperContext, FULL_FRAME))) throw new Error('The preview video layout changed.');
            const size = imageSize(item.data);
            if (!size || firstSize && (size.width !== firstSize.width || size.height !== firstSize.height)) throw new Error('The preview size changed while recording.');
            if (!child) {
              firstSize = size;
              const crop = stereo ? 'crop=trunc(iw/4)*2:trunc(ih/2)*2:0:0,' : '';
              const filter = `${crop}scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30`;
              child = (options.spawnEncoder ?? spawn)(selectedEncoder.exe, ['-hide_banner', '-loglevel', 'error', '-analyzeduration', '0', '-probesize', '32', '-f', 'matroska', '-i', 'pipe:0', '-an', '-vf', filter, '-fps_mode', 'passthrough', '-c:v', `${options.format}_${suffix}`, ...(options.format === 'hevc' ? ['-tag:v', 'hvc1'] : []), '-pix_fmt', 'yuv420p', '-movflags', 'empty_moov+default_base_moof+frag_keyframe', '-frag_duration', '1000000', '-f', 'mp4', 'pipe:1'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
              writerClosed = new Promise<void>(resolve => child!.once('close', code => { finishEncoder(code); resolve(); }));
              child.on('error', () => stop('The hardware video encoder could not be started.'));
              child.stdin!.on('error', () => stop('The hardware video encoder stopped accepting frames.'));
              child.stderr!.on('data', () => {});
              output = handle!.createWriteStream({ autoClose: false });
              output.on('error', () => stop('The reserved video could not be written.'));
              child.stdout!.pipe(output);
              outputDone = once(output, 'finish'); outputDone.catch(() => {});
              child.stdout!.once('data', () => { started = true; resolveOpen({ width: stereo ? Math.floor(firstSize!.width / 4) * 2 : Math.floor(firstSize!.width / 2) * 2, height: Math.floor(firstSize!.height / 2) * 2 }); });
              if (!child.stdin!.write(streamHeader(firstSize.width, firstSize.height))) await drained();
            }
            if (!child.stdin!.write(streamFrame(item.data, item.timestamp))) await drained();
          }
        } catch (error) { stop((error as Error).message); }
        finally { writing = false; if (inputEnded) { if (child) child.stdin?.end(); else finishEncoder(null); } }
      };
      const cast = { format: 'jpeg', quality: 80, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 };
      let lastFrameAt = Date.now(), refresh: Promise<void> | undefined, finalFrame: (() => void) | undefined;
      const restart = (last: boolean) => {
        const previous = refresh ?? Promise.resolve();
        const next = previous.then(async () => {
          if (ended) return;
          await preview.pipe.send('Page.stopScreencast', {}, preview.sessionId);
          let timer: ReturnType<typeof setTimeout> | undefined;
          const received = last ? new Promise<void>(resolve => { finalFrame = resolve; timer = setTimeout(resolve, 1500); }) : undefined;
          await preview.pipe.send('Page.startScreencast', cast, preview.sessionId);
          if (received) { await received; clearTimeout(timer); finalFrame = undefined; }
        });
        refresh = next;
        void next.finally(() => { if (refresh === next) refresh = undefined; }).catch(() => {});
        return next;
      };
      const heartbeat = setInterval(() => {
        if (!ended && !stopping && !refresh && Date.now() - lastFrameAt >= 800) void restart(false).catch(() => stop('The preview connection ended.'));
      }, 1000);
      const finishInput = () => {
        if (inputEnded) return;
        clearInterval(heartbeat); unsubscribe();
        void preview.pipe.send('Page.stopScreencast', {}, preview.sessionId).catch(() => {});
        inputEnded = true;
        if (!writing) { if (child) child.stdin?.end(); else finishEncoder(null); }
        if (child && child.exitCode === null) {
          const timer = setTimeout(() => { if (child?.exitCode === null) { reason ??= 'The video encoder did not finish in time.'; child.kill(); } }, 5000);
          timer.unref(); void writerClosed.finally(() => clearTimeout(timer));
        }
      };
      cleanup = finishInput;
      stopInput = finish => {
        if (!finish) { finishInput(); return; }
        void restart(true).catch(() => { reason ??= 'The preview could not finish its last frame.'; }).finally(() => { ended = true; finishInput(); });
      };
      unsubscribe = preview.pipe.onEvent(event => {
        if (event.method === 'Browser.pipeClosed') return stop('The preview connection ended.');
        if (event.method === 'Target.detachedFromTarget' && event.params?.sessionId === preview.sessionId) return stop('The preview page was closed.');
        if (event.sessionId !== preview.sessionId) return;
        if (['Page.frameStartedNavigating', 'Page.frameNavigated', 'Page.navigatedWithinDocument', 'Page.frameDetached', 'Page.frameAttached'].includes(event.method)) return stop('The preview navigated or was replaced.');
        if (event.method !== 'Page.screencastFrame') return;
        const params = event.params as { data?: string; sessionId?: number; metadata?: { timestamp?: number } } | undefined;
        if (!params || typeof params.sessionId !== 'number') return stop('The preview sent an invalid frame.');
        void preview.pipe.send('Page.screencastFrameAck', { sessionId: params.sessionId }, preview.sessionId).catch(() => stop('The preview connection ended.'));
        if (ended) return;
        if (typeof params.data !== 'string' || !Number.isFinite(params.metadata?.timestamp)) return stop('The preview returned a frame without a timestamp.');
        if (params.data.length > 8 * 1024 * 1024) { dropped++; return; }
        lastFrameAt = Date.now();
        if (queue.length >= 6) { dropped++; if (!finalFrame) return; queue.pop(); }
        const timestamp = params.metadata!.timestamp!;
        base ??= timestamp;
        const time = Math.round((timestamp - base) * 1000);
        if (time <= lastTimestamp) { dropped++; return; }
        lastTimestamp = time;
        queue.push({ data: Buffer.from(params.data, 'base64'), timestamp: time });
        void pump();
        finalFrame?.();
      });
      await preview.pipe.send('Page.startScreencast', cast, preview.sessionId);
      if (ended) stopInput(false);
      const code = await encoded;
      ended = true; finishInput();
      await outputDone;
      if (code !== 0 && !reason) reason = 'The hardware encoder could not record this format.';
      if (!started) rejectOpen(new Error(reason ?? 'The hardware encoder did not produce a video.'));
      outcome = { ok: code === 0 && !reason, dropped, ...(reason ? { reason } : {}) };
    } catch (error) {
      const message = (error as Error).message;
      rejectOpen(new Error(message));
      outcome = { ok: false, reason: message, dropped };
    } finally {
      ended = true; cleanup(); unsubscribe();
      await clearLayout();
      if (child && child.exitCode === null && child.signalCode === null) child.kill();
      await writerClosed;
      output?.destroy();
      await handle?.close().catch(() => {});
      resolveClose(outcome);
    }
  })();
  return { opened, closed, stop: () => stop() };
}
