import type { Readable, Writable } from 'node:stream';
import { CdpPipe } from './cdp-pipe.ts';

export interface OwnedPreview {
  pipe: CdpPipe;
  targetId: string;
  sessionId: string;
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
  return { pipe, targetId, sessionId };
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

export interface BrowserVideoOptions {
  preview: Promise<OwnedPreview>;
  file: string;
  fileId: string;
  format: VideoFormat;
  encoder: { exe: string; vendor: number };
  /** The current run and its exact expected top-level address. */
  address(): string | null;
  stereo?: boolean;
}

/** A live encoder behind the existing video service; only the panel writes the reserved file. */
export function startBrowserVideo(options: BrowserVideoOptions): HostClip {
  let resolveOpen!: (size: { width: number; height: number }) => void, rejectOpen!: (error: Error) => void;
  let resolveClose!: (answer: HostVideoStop) => void;
  const opened = new Promise<{ width: number; height: number }>((resolve, reject) => { resolveOpen = resolve; rejectOpen = reject; });
  opened.catch(() => {});
  const closed = new Promise<HostVideoStop>(resolve => { resolveClose = resolve; });
  let ended = false, reason: string | undefined, child: ChildProcess | undefined, unsubscribe = () => {};
  let stopInput: (() => void) | undefined, dropped = 0;
  const stop = (why?: string) => { if (ended) return; ended = true; reason ??= why; stopInput?.(); };

  void (async () => {
    let handle: Awaited<ReturnType<typeof fs.open>> | undefined, started = false;
    try {
      const preview = await options.preview, address = options.address();
      if (!address) throw new Error('The preview is no longer owned by this run.');
      const before = await fs.lstat(options.file);
      if (!before.isFile()) throw new Error('The reserved video is not a regular file.');
      handle = await fs.open(options.file, 'r+');
      const stats = await handle.stat({ bigint: true });
      if (`${stats.dev}:${stats.ino}` !== options.fileId || stats.size !== 0n) throw new Error('The reserved video was replaced.');
      const tree = await preview.pipe.send<{ frameTree: { frame: { id: string; loaderId: string; url: string } } }>('Page.getFrameTree', {}, preview.sessionId);
      const frame = tree.frameTree.frame;
      if (frame.url !== address || options.address() !== address) throw new Error('The preview has navigated away from this run.');
      const vendor = options.encoder.vendor;
      const suffix = vendor === 0x10de ? 'nvenc' : vendor === 0x1002 ? 'amf' : vendor === 0x8086 ? '' : 'mf';
      if (!suffix || suffix === 'mf' && options.format === 'av1') throw new Error('No hardware encoder on this PC records that format.');
      if (ended) throw new Error(reason ?? 'The video was stopped before it started.');
      const queue: { data: Buffer; timestamp: number }[] = [];
      let base: number | undefined, writing = false, inputEnded = false, firstSize: { width: number; height: number } | undefined;
      let output: ReturnType<NonNullable<typeof handle>['createWriteStream']> | undefined;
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
            const current = await preview.pipe.send<{ frameTree: { frame: { id: string; loaderId: string; url: string } } }>('Page.getFrameTree', {}, preview.sessionId);
            if (ended && reason) break;
            if (options.address() !== address || current.frameTree.frame.id !== frame.id || current.frameTree.frame.loaderId !== frame.loaderId || current.frameTree.frame.url !== address) throw new Error('The preview navigated or was replaced.');
            if (!child) {
              firstSize = imageSize(item.data) ?? undefined;
              if (!firstSize) throw new Error('The preview returned an invalid frame.');
              const crop = options.stereo ? 'crop=trunc(iw/4)*2:trunc(ih/2)*2:0:0,' : '';
              const filter = `${crop}scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
              child = spawn(options.encoder.exe, ['-hide_banner', '-loglevel', 'error', '-analyzeduration', '0', '-probesize', '32', '-f', 'matroska', '-i', 'pipe:0', '-an', '-vf', filter, '-fps_mode', 'passthrough', '-c:v', `${options.format}_${suffix}`, '-pix_fmt', 'yuv420p', '-movflags', 'empty_moov+default_base_moof+frag_keyframe', '-frag_duration', '1000000', '-f', 'mp4', 'pipe:1'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
              child.once('close', code => finishEncoder(code));
              child.on('error', () => stop('The hardware video encoder could not be started.'));
              child.stdin!.on('error', () => stop('The hardware video encoder stopped accepting frames.'));
              child.stderr!.on('data', () => {});
              output = handle!.createWriteStream({ autoClose: false });
              output.on('error', () => stop('The reserved video could not be written.'));
              child.stdout!.pipe(output);
              outputDone = once(output, 'finish'); outputDone.catch(() => {});
              child.stdout!.once('data', () => { started = true; resolveOpen({ width: options.stereo ? Math.floor(firstSize!.width / 2) : firstSize!.width, height: firstSize!.height }); });
              if (!child.stdin!.write(streamHeader(firstSize.width, firstSize.height))) await drained();
            }
            if (!child.stdin!.write(streamFrame(item.data, item.timestamp))) await drained();
          }
        } catch (error) { stop((error as Error).message); }
        finally { writing = false; if (inputEnded) { if (child) child.stdin?.end(); else finishEncoder(null); } }
      };
      stopInput = () => {
        unsubscribe();
        void preview.pipe.send('Page.stopScreencast', {}, preview.sessionId).catch(() => {});
        inputEnded = true;
        if (!writing) { if (child) child.stdin?.end(); else finishEncoder(null); }
      };
      unsubscribe = preview.pipe.onEvent(event => {
        if (event.method === 'Browser.pipeClosed') return stop('The preview connection ended.');
        if (event.method === 'Target.detachedFromTarget' && event.params?.sessionId === preview.sessionId) return stop('The preview page was closed.');
        if (event.sessionId !== preview.sessionId) return;
        if (event.method === 'Page.frameNavigated' && (event.params?.frame as { parentId?: string } | undefined)?.parentId === undefined) return stop('The preview navigated away from this run.');
        if (event.method !== 'Page.screencastFrame') return;
        const params = event.params as { data?: string; sessionId?: number; metadata?: { timestamp?: number } } | undefined;
        if (!params || typeof params.sessionId !== 'number') return stop('The preview sent an invalid frame.');
        void preview.pipe.send('Page.screencastFrameAck', { sessionId: params.sessionId }, preview.sessionId).catch(() => stop('The preview connection ended.'));
        if (ended || typeof params.data !== 'string' || typeof params.metadata?.timestamp !== 'number') return;
        if (queue.length >= 6) { dropped++; return; }
        base ??= params.metadata.timestamp;
        queue.push({ data: Buffer.from(params.data, 'base64'), timestamp: Math.max(0, Math.round((params.metadata.timestamp - base) * 1000)) });
        void pump();
      });
      await preview.pipe.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 }, preview.sessionId);
      if (ended) stopInput();
      const code = await encoded;
      await outputDone;
      output?.destroy();
      if (code !== 0 && !reason) reason = 'The hardware encoder could not record this format.';
      if (!started) rejectOpen(new Error(reason ?? 'The hardware encoder did not produce a video.'));
      await handle.close(); handle = undefined;
      resolveClose({ ok: code === 0 && !reason, dropped, ...(reason ? { reason } : {}) });
    } catch (error) {
      const message = (error as Error).message;
      rejectOpen(new Error(message));
      resolveClose({ ok: false, reason: message });
    } finally { unsubscribe(); await handle?.close().catch(() => {}); }
  })();
  return { opened, closed, stop: () => stop() };
}
