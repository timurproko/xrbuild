// The Recordings drawer: photos and Hands takes in one newest-first grid, their full-window viewer, and the capture slot
// in the run bar. Core mounts it when the bundled Recorder is on; photos use core's /api/screenshots route and takes the
// Recorder's own route, each through an extension host.
import { runControlTarget, type RunControlHost } from '../../design-system/run-control-target.ts';
import { forwardRef, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointer } from 'react';
import { createPortal } from 'react-dom';
import { Badge, Grid, Icon, IconButton, Media, MediaCard, ResizeHandle, SecondaryTabs, Select, Slider, Timeline, type TimelineRange, type XrbIconName } from '../../design-system/components/index.ts';
import { ContextMenu, EmptyState, MenuItem, Popover } from '../../design-system/composites/index.ts';
import { drawInto } from '../../design-system/components/draw.tsx';
import { showCopyStatus } from '../../design-system/enhancers/job-log.js';
import { drawPose, loadTable, newPose, poseAt, stillTable, type Framing, type FrameTable } from './hand-canvas.ts';
import { FORMAT_LABELS, PLATFORMS, PLATFORM_LABELS, clock, createStore, filtered, itemsOf, liveTake, tileHint, useStore, type HandsCapture, type Item, type Photo, type PhotoCapture, type RecordingsState, type Store, type Take, type Video } from './model.ts';

type Eye = 'left' | 'right';
type View = Eye | 'compare';
// The extension host is a frozen object of functions built in panel-extensions.js; it has no type declaration.
type Host = any;
/** A joint a WebXR page reported as invalid is null; it is neither drawn nor given a position. */
interface Skeleton { durationMs: number; bones: number[][]; frames: { t: number; hands: { handedness: string; k: (number[] | null)[]; s: number }[] }[]; poster: number | null; view: Framing | null }
/** The mode chosen in the capture menu outlives each bar's slot, which the run bars may rebuild; `seen` is the run each bar last named by its identity (app and start time), so a bar that names a different or a new run starts on Photo once; readiness changes within a run keep the choice. */
interface CaptureChoice { mode: 'photo' | 'video' | 'hands'; seen: WeakMap<Element, { id: string | null }> }
interface Context {
  photos: Host; hands: Host; store: Store; choice: CaptureChoice;
  refreshPhotos(): Promise<void>; refreshHands(): Promise<void>; refreshCapture(): Promise<void>;
  addPhoto(photo: Photo): void;
}

// A read may apply while a later request is still in flight, but never after a newer reading or a local save.
function orderedReading<T>(read: () => Promise<T>, apply: (next: T) => void) {
  let requested = 0, applied = 0;
  return {
    async refresh() {
      const revision = ++requested, value = await read();
      if (revision > applied) { applied = revision; apply(value); }
    },
    supersede() { applied = ++requested; },
  };
}

const EYE_KEY = 'panel.screenshotEye';
const storedEye = (): Eye => { try { return localStorage.getItem(EYE_KEY) === 'right' ? 'right' : 'left'; } catch { return 'left'; } };
/** Every drawer tile shares one ratio; a capture of another shape is cropped to it, as in the design prototype. */
const TILE_RATIO = '16 / 9';
const typeIcon = { photo: 'camera', video: 'video-camera', hands: 'hand', input: 'video-camera' } as const;
/** What the viewer's accessible name says after the recording's name. */
const KIND_WORD = { photo: 'photo', video: 'video', hands: 'Hands take', input: 'App input take' } as const;

/** What a photo and a video share: both eyes side by side in one picture, or one view. */
type Shape = Pick<Photo, 'width' | 'height'> & { layout?: Photo['layout'] };
/** One eye's shape as width over height; the stage gives the picture the largest box of this shape. */
function shape(photo: Shape): React.CSSProperties {
  const ratio = (photo.layout === 'sbs' ? photo.width / 2 : photo.width) / photo.height;
  return { aspectRatio: String(ratio), ['--frame-ratio' as string]: String(ratio) };
}
/** Source columns of the eye's inner edge that stay out of view: the filter blends the other eye into them. */
const EYE_CROP_PX = 1.5;
function eyeCrop(photo: Shape): React.CSSProperties {
  const half = photo.width / 2;
  return { ['--eye-width' as string]: `${200 * half / (half - EYE_CROP_PX)}%`, ['--eye-shift' as string]: `${-100 * (half + EYE_CROP_PX) / (half - EYE_CROP_PX)}%` };
}
/** The viewer's own image for one eye; a stereo capture holds both side by side and one half shows through the frame. */
function Frame({ photo, src, eye, className, onBroken }: { photo: Photo; src: string; eye: Eye; className?: string; onBroken(): void }) {
  return <Media className={className ? `shot-frame ${className}` : 'shot-frame'} data-layout={photo.layout} data-eye={eye} style={shape(photo)}><img src={src} alt="" draggable={false} style={photo.layout === 'sbs' ? eyeCrop(photo) : undefined} onError={onBroken} /></Media>;
}

async function eyeBlob(photo: Photo, src: string, eye: Eye): Promise<Blob> {
  const image = new Image(); image.src = src; await image.decode();
  const width = photo.layout === 'sbs' ? Math.floor(image.naturalWidth / 2) : image.naturalWidth;
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = image.naturalHeight;
  canvas.getContext('2d')!.drawImage(image, photo.layout === 'sbs' && eye === 'right' ? width : 0, 0, width, image.naturalHeight, 0, 0, width, image.naturalHeight);
  return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the image')), 'image/png'));
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = name; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
/**
 * Chrome and Edge on a computer open the system's save dialog; another browser has none and downloads the file. The
 * dialog opens before the picture is drawn, because it needs the press that chose the row, and a cancelled dialog saves
 * nothing.
 */
async function saveAs(name: string, picture: () => Promise<Blob>) {
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (!picker) { download(await picture(), name); return; }
  let handle: FileSystemFileHandle;
  try { handle = await picker.call(window, { suggestedName: name, types: [{ description: 'PNG image', accept: { 'image/png': ['.png'] } }] }); }
  catch (error) { if ((error as Error).name === 'AbortError') return; throw error; }
  const file = await handle.createWritable();
  try { await file.write(await picture()); } finally { await file.close(); }
}

/** One hand's 21 joints drawn from the saved panel-metre coordinates (x right, y up). */
function Pose({ skeleton, index }: { skeleton: Skeleton; index: number }) {
  const hands = skeleton.frames[index]?.hands ?? [];
  const points = hands.flatMap(hand => hand.k.filter((p): p is number[] => !!p));
  if (!points.length) return <svg className="rec-skeleton" viewBox="0 0 1 1" role="img" aria-label="No hand visible" />;
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), size = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 0.05), pad = size * 0.12;
  const at = (p: number[]) => [(p[0] - x0 + pad) / (size + pad * 2), 1 - (p[1] - y0 + pad) / (size + pad * 2)];
  return <svg className="rec-skeleton" viewBox="0 0 1 1" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Hand skeleton">
    {hands.map((hand, h) => <g key={h}>
      {skeleton.bones.map(([a, b], i) => { const p = hand.k[a], q = hand.k[b]; if (!p || !q) return null; const [x1, y1] = at(p), [x2, y2] = at(q); return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />; })}
      {hand.k.map((p, i) => { if (!p) return null; const [cx, cy] = at(p); return <circle key={i} cx={cx} cy={cy} r={0.012} />; })}
    </g>)}
  </svg>;
}
/** What a tile shows: the take's clearest pose, saved beside it, so showing a tile never reads the take. */
function useStill(host: Host | null, take: Take): Skeleton | null | undefined {
  const [value, setValue] = useState<{ id: string; still: Skeleton | null }>();
  useEffect(() => {
    let live = true;
    if (!host) return;
    host.request('still', { method: 'POST', body: { id: take.id } }).then((next: Skeleton) => { if (live) setValue({ id: take.id, still: next }); }, () => { if (live) setValue({ id: take.id, still: null }); });
    return () => { live = false; };
  }, [host, take.id]);
  return value?.id === take.id ? value.still : undefined;
}

/** A take's frames do not change with its range or name, so only another take asks again. */
function useFrameTable(host: Host | null, take: Take): FrameTable | null | undefined {
  const [value, setValue] = useState<{ id: string; table: FrameTable | null }>();
  useEffect(() => {
    let live = true;
    if (!host) return;
    loadTable(body => host.request('skeleton', { method: 'POST', body }), take.id, () => !live).then((table: FrameTable) => { if (live) setValue({ id: take.id, table }); }, () => { if (live) setValue({ id: take.id, table: null }); });
    return () => { live = false; };
  }, [host, take.id]);
  return value?.id === take.id ? value.table : undefined;
}

function Tile({ item, ctx, current, onOpen, onMenu }: { item: Item; ctx: Context; current: boolean; onOpen(): void; onMenu(event: MouseEvent): void }) {
  const skeleton = useStill(item.take ? ctx.hands : null, item.take ?? ({ id: '', revision: '' } as Take));
  const [broken, setBroken] = useState(false);
  const photo = item.photo, video = item.video;
  const picture = video
    ? broken ? null : <video className="rec-eye" src={`${ctx.photos.assetUrl(`video?id=${video.id}`)}#t=0.1`} preload="metadata" muted playsInline onError={() => setBroken(true)} />
    : photo
    ? broken ? null : <img className="rec-eye" data-layout={photo.layout} src={ctx.photos.assetUrl(`image?id=${photo.id}`)} alt="" draggable={false} style={photo.layout === 'sbs' ? eyeCrop(photo) : undefined} onError={() => setBroken(true)} />
    : skeleton && skeleton.poster !== null ? <Pose skeleton={skeleton} index={skeleton.poster} /> : null;
  return <MediaCard current={current} onClick={onOpen} onContextMenu={onMenu} aria-label={`${item.title}, ${PLATFORM_LABELS[item.platform]}, ${FORMAT_LABELS[item.type]}`} data-tooltip={tileHint(item)}
    ratio={TILE_RATIO} picture={picture} empty={(photo || video) && broken ? 'Cannot be shown' : undefined}
    marks={<>{item.stereo ? <span role="img" aria-label="Stereo"><Icon name="stereo" /></span> : null}<Icon name={typeIcon[item.type]} /></>}
    name={item.title} meta={PLATFORM_LABELS[item.platform]} corner={video ? clock(video.durationMs) : undefined} />;
}

interface MenuRow { label: string; disabled?: boolean; tone?: 'danger'; run(): void }
/** The viewer's three-dot menu is the shared Popover: a ContextMenu opened by a left click is closed again by the Apps page's document-wide click handler. */
function ActionMenu({ rows }: { rows: MenuRow[] }) {
  return <Popover icon="more-vertical" label="More actions" menuLabel="Viewer actions">
    {close => rows.map(row => <MenuItem key={row.label} disabled={row.disabled} tone={row.tone} onClick={event => {
      // After a row runs, focus goes back to the viewer, so the arrow keys step recordings again. It goes there before the
      // row runs too: a confirmation the row opens hands focus back to what had it, and the closed menu cannot take it.
      const viewer = event.currentTarget.closest<HTMLElement>('dialog');
      close(); viewer?.focus({ preventScroll: true }); row.run();
      requestAnimationFrame(() => viewer?.focus({ preventScroll: true }));
    }}>{row.label}</MenuItem>)}
  </Popover>;
}

/**
 * Copied or Copy failed shows just before the button on the header's row, as in the log blocks. Only where that spot
 * would reach the eye switch or the name is it marked data-below, and it drops under the button over the stage.
 */
function showCopied(button: HTMLButtonElement, ok: boolean) {
  showCopyStatus(button, ok);
  const pill = button.parentElement?.querySelector<HTMLElement>(':scope > .ds-copy-pill'), bar = button.closest<HTMLElement>('.shot-bar');
  if (!pill || !bar) return;
  pill.removeAttribute('data-below');
  const edge = pill.getBoundingClientRect().left - 6, row = bar.getBoundingClientRect().bottom;
  // The platform badge counts only while it is on the row; wrapped out of it, it is not on screen.
  const tight = [...bar.querySelectorAll<HTMLElement>('.shot-eyes .ds-secondary-tabs, .shot-title > *')].some(part => { const box = part.getBoundingClientRect(); return box.bottom <= row && box.right > edge; });
  if (tight) pill.setAttribute('data-below', '');
}

/** The keys a slider answers, as the percent they move the divider to. */
const WIPE_KEYS: Record<string, (at: number) => number> = { ArrowLeft: at => at - 1, ArrowDown: at => at - 1, ArrowRight: at => at + 1, ArrowUp: at => at + 1, PageDown: at => at - 10, PageUp: at => at + 10, Home: () => 0, End: () => 100 };
const percent = (value: number) => Math.min(100, Math.max(0, value));

/**
 * Compare: each eye shows only on its own side of the divider, so one never shows through the other's transparent parts.
 * The divider is the panel's resize handle, as wide as its round handle along the whole line: a drag on the line or the
 * handle moves it by as much as the pointer moves, keeps moving it off the line, and moves nothing else.
 */
function Wipe({ photo, wipe, onWipe, children }: { photo: Shape; wipe: number; onWipe(value: number): void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = (event: ReactPointer<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // No focus, text selection or image drag starts from the press; the viewer keeps focus for its arrow keys.
    event.preventDefault();
    const grip = event.currentTarget, viewer = grip.closest('dialog'), width = box.current!.getBoundingClientRect().width;
    const startX = event.clientX, start = wipe;
    grip.setPointerCapture(event.pointerId);
    viewer?.setAttribute('data-resizing', '');
    const move = (next: PointerEvent) => onWipe(percent(start + (next.clientX - startX) / width * 100));
    // The release sets the divider too: Chrome can deliver a release before the last move of the same frame.
    const end = (last: PointerEvent) => { if (last.type === 'pointerup') move(last); grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end); viewer?.removeAttribute('data-resizing'); };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  };
  return <div className="cp-wipe" ref={box} style={{ ['--wipe' as string]: `${wipe}%`, ...shape(photo) }}>
    {children}
    <span className="cp-wipe-tag" data-side="left">Left eye</span><span className="cp-wipe-tag" data-side="right">Right eye</span>
    <span className="cp-wipe-line" aria-hidden="true"><span className="cp-wipe-handle"><Icon name="chevron-left" size="sm" /><Icon name="chevron-right" size="sm" /></span></span>
    <ResizeHandle className="cp-wipe-grip" label="Compare divider" min={0} max={100} now={Math.round(wipe)} onPointerDown={drag}
      onKeyDown={event => { const to = WIPE_KEYS[event.key]; if (!to) return; event.preventDefault(); onWipe(percent(to(Math.round(wipe)))); }} />
  </div>;
}

/** Where the open recording sits among those shown; `arrived` is the arrow (-1 or 1) a key pressed to open it, so the new viewer keeps focus on that arrow. */
interface Place { index: number; total: number; arrived: number }
/** Play, Repeat, the timeline and the time; all times are milliseconds. */
interface Transport { playing: boolean; onToggle(): void; repeat: boolean; onRepeat(): void; at: number; length: number; step: number; onSeek(ms: number): void; range?: TimelineRange; disabled?: boolean }
interface ViewerProps {
  item: Item; place: Place; onStep(by: number, arrow?: boolean): void; onClose(): void;
  eyes?: { view: View; onView(view: View): void }; onCopy?(button: HTMLButtonElement): void; menu?: MenuRow[]; transport?: Transport; children: React.ReactNode;
  /** Every format's menu ends with these rows, so a format gets them by passing the handlers. */
  onReveal?(): void; onDelete?(): void;
}

const IDLE_MS = 2500;

/** The one viewer frame every format uses: a header at one height, the recording edge to edge, and one bar over it. A format only says which parts it has. */
function Viewer({ item, place, onStep, onClose, eyes, onCopy, menu = [], transport, children, onReveal, onDelete }: ViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null), arrows = useRef<HTMLDivElement>(null);
  const rows: MenuRow[] = [...menu, ...onReveal ? [{ label: 'Show in folder', run: onReveal }] : [], ...onDelete ? [{ label: 'Delete', tone: 'danger' as const, run: onDelete }] : []];
  const live = useRef({ onStep, onClose, transport }); live.current = { onStep, onClose, transport };
  // The viewer takes focus when it opens, so no ring shows and Tab starts at the header. Arriving by a key press on an
  // arrow keeps focus on that arrow; where it is off in the new recording, the other arrow takes it.
  useEffect(() => {
    if (place.arrived) (arrows.current?.querySelector<HTMLButtonElement>(`[data-step="${place.arrived}"]:not(:disabled)`) ?? arrows.current?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus({ preventScroll: true });
    else dialog.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const viewer = dialog.current!;
    const menuOpen = () => !!viewer.querySelector('[role="menu"]:not([hidden])');
    // The bar leaves after 2.5 s without input and returns on any input, as the Hands page does in full screen. The mark is
    // set on the element itself, so the press that follows a pointer move already reaches the bar.
    let timer = 0;
    const busy = () => menuOpen() || !!viewer.querySelector('.shot-overlay:hover, .shot-overlay :focus-visible');
    const arm = () => { clearTimeout(timer); timer = window.setTimeout(() => { if (busy()) arm(); else viewer.setAttribute('data-idle', ''); }, IDLE_MS); };
    const wake = () => { viewer.removeAttribute('data-idle'); arm(); };
    const key = (event: KeyboardEvent) => {
      wake();
      if (event.defaultPrevented || menuOpen()) return;
      // Focus sits on a control only when Tab put it there (a pointer press hands focus back to the viewer), so the focused control owns its keys.
      const target = event.target instanceof Element ? event.target : null;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (target?.matches('input[type="range"], [role="tab"], [role="separator"]')) return;
        live.current.onStep(event.key === 'ArrowLeft' ? -1 : 1);
      } else if (event.key === ' ' && live.current.transport && !live.current.transport.disabled) {
        if (target?.matches('button, [role="tab"]')) return;
        live.current.transport.onToggle();
      } else if (event.key === 'Escape') live.current.onClose();
      else return;
      event.preventDefault(); event.stopPropagation();
    };
    // A press with the pointer never leaves focus on a control: it returns to the viewer, except inside an open menu.
    const settle = () => requestAnimationFrame(() => { const at = document.activeElement; if (at instanceof HTMLElement && at !== viewer && viewer.contains(at) && !at.closest('[role="menu"]')) viewer.focus({ preventScroll: true }); });
    const moves = ['pointermove', 'pointerdown', 'wheel'] as const;
    for (const type of moves) viewer.addEventListener(type, wake, true);
    viewer.addEventListener('pointerup', settle);
    document.addEventListener('keydown', key, true);
    // The menu opens under the header's buttons, so a neighbour's tooltip would cover its rows: none shows while it is open.
    const actions = viewer.querySelector<HTMLElement>('.shot-actions');
    const quiet = new MutationObserver(() => actions?.toggleAttribute('data-no-tooltip', menuOpen()));
    quiet.observe(viewer, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    arm();
    return () => { clearTimeout(timer); quiet.disconnect(); for (const type of moves) viewer.removeEventListener(type, wake, true); viewer.removeEventListener('pointerup', settle); document.removeEventListener('keydown', key, true); };
  }, []);
  return (
    <dialog className="ds-dialog shot-viewer" tabIndex={-1} aria-label={`${item.title} ${KIND_WORD[item.type]}`} ref={element => { dialog.current = element; if (element && !element.open) element.showModal(); }} onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="shot-bar">
        <div className="shot-title ds-brand"><strong className="ds-brand" title={item.title}>{item.title}</strong> <span className="shot-platform">{PLATFORM_LABELS[item.platform]}</span></div>
        <div className="shot-eyes">{eyes ? <SecondaryTabs label="Eye" selected={eyes.view} onSelect={key => eyes.onView(key as View)} tabs={[{ key: 'left', label: 'Left' }, { key: 'right', label: 'Right' }, { key: 'compare', label: 'Compare' }]} /> : null}</div>
        <div className="shot-actions">
          {onCopy ? <IconButton icon="copy" label="Copy image" onClick={event => onCopy(event.currentTarget)} /> : null}
          {rows.length ? <ActionMenu rows={rows} /> : null}
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>
      </div>
      <div className="shot-stage">
        {children}
        <div className="shot-overlay" data-transport={transport ? '' : undefined}>
          {transport ? <Timeline at={transport.at} length={transport.length} step={transport.step} onSeek={transport.onSeek} range={transport.range} disabled={transport.disabled} time={ms => clock(ms, transport.length)} /> : null}
          <div className="shot-overlay-row">
            {transport ? <div className="shot-transport">
              <IconButton className="shot-play" icon={transport.playing ? 'pause' : 'play'} label={transport.playing ? 'Pause' : 'Play'} disabled={transport.disabled} onClick={transport.onToggle} />
              <IconButton className="shot-repeat" icon="repeat" label="Repeat" pressed={transport.repeat} disabled={transport.disabled} onClick={transport.onRepeat} />
            </div> : null}
            <div className="shot-nav" ref={arrows}>
              <IconButton icon="chevron-left" label="Previous recording" data-step="-1" disabled={place.index <= 0} onClick={event => onStep(-1, event.detail === 0)} />
              <span className="shot-count">{place.index + 1} of {place.total}</span>
              <IconButton icon="chevron-right" label="Next recording" data-step="1" disabled={place.index >= place.total - 1} onClick={event => onStep(1, event.detail === 0)} />
            </div>
            {transport ? <span className="shot-time">{clock(transport.at, transport.length)} / {clock(transport.length, transport.length)}</span> : null}
          </div>
        </div>
      </div>
    </dialog>
  );
}

/** The video's own element, playing from the start when it opens. */
const VideoFrame = forwardRef<HTMLVideoElement, { video: Video; src: string; loop: boolean; onBroken(): void; onPlaying(playing: boolean): void; onEnded(): void }>(function VideoFrame({ video, src, loop, onBroken, onPlaying, onEnded }, ref) {
  return <Media className="shot-frame" style={shape(video)}>
    <video ref={ref} src={src} preload="auto" autoPlay muted playsInline loop={loop} onError={onBroken} onPlay={() => onPlaying(true)} onPause={() => onPlaying(false)} onEnded={onEnded} />
  </Media>;
});

/**
 * The save dialog opens on the press that chose the row, before any bytes arrive, and the file streams into it, so a long
 * clip is never held in memory and a cancelled dialog fetches nothing. A browser without the dialog downloads from the
 * address itself, which streams as well.
 */
const failureOf = async (response: Response) => ((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Could not save the video';
async function saveVideo(name: string, url: string) {
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  // Without the dialog the browser's own download streams the file from its address, and it does not save an error answer as a download.
  // The clip is asked for one byte first, so a refusal is shown here.
  if (!picker) {
    const probe = await fetch(url, { headers: { Range: 'bytes=0-0' } });
    if (!probe.ok) throw new Error(await failureOf(probe));
    void probe.body?.cancel();
    const link = document.createElement('a'); link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
    return;
  }
  let handle: FileSystemFileHandle;
  try { handle = await picker.call(window, { suggestedName: name, types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] }); }
  catch (error) { if ((error as Error).name === 'AbortError') return; throw error; }
  const file = await handle.createWritable();
  try {
    const response = await fetch(url);
    if (!response.ok || !response.body) throw new Error(await failureOf(response));
    await response.body.pipeTo(file);
  } catch (error) { await file.abort().catch(() => {}); throw error; }
}

function VideoViewer({ ctx, item, place, onStep, onClose, onDelete }: FormatViewerProps) {
  const video = item.video!, src = ctx.photos.assetUrl(`video?id=${video.id}`);
  const [broken, setBroken] = useState(false);
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(false), [repeat, toggleRepeat] = useRepeat();
  const main = useRef<HTMLVideoElement>(null);
  const fail = (message: string) => ctx.photos.ui.notify({ id: 'recordings-error', title: 'Recordings', message, tone: 'warn' });
  useEffect(() => {
    if (!playing) return;
    let handle = 0;
    const tick = () => { const player = main.current; if (!player) return; setAt(player.currentTime * 1000); handle = requestAnimationFrame(tick); };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [playing]);
  const toggle = () => {
    const player = main.current; if (!player) return;
    if (playing) { player.pause(); return; }
    if (player.ended) { player.currentTime = 0; setAt(0); }
    void player.play().catch(() => setBroken(true));
  };
  const seek = (ms: number) => { if (main.current) main.current.currentTime = ms / 1000; setAt(ms); };
  const menu: MenuRow[] = [{ label: 'Save…', run: () => void saveVideo(`${item.title}.mp4`, src).catch(error => fail((error as Error).message)) }];
  return (
    <Viewer item={item} place={place} onStep={onStep} onClose={onClose} menu={menu} onDelete={onDelete}
      transport={{ playing, onToggle: toggle, repeat, onRepeat: toggleRepeat, at, length: video.durationMs, step: 100, onSeek: seek, disabled: broken }}>
      {broken ? <EmptyState variant="plain">Cannot be shown</EmptyState> : <>
        <VideoFrame ref={main} video={video} src={src} loop={repeat} onBroken={() => setBroken(true)} onPlaying={setPlaying} onEnded={() => setAt(video.durationMs)} />
      </>}
    </Viewer>
  );
}

interface FormatViewerProps { ctx: Context; item: Item; place: Place; onStep(by: number, arrow?: boolean): void; onClose(): void; onReveal?(): void; onDelete(): void }

function PhotoViewer({ ctx, item, place, onStep, onClose, onDelete }: FormatViewerProps) {
  const photo = item.photo!, stereo = photo.layout === 'sbs', src = ctx.photos.assetUrl(`image?id=${photo.id}`);
  const [view, setViewState] = useState<View>(storedEye);
  const [wipe, setWipe] = useState(50), [broken, setBroken] = useState(false);
  const setView = (value: View) => { setViewState(value); if (value !== 'compare') try { localStorage.setItem(EYE_KEY, value); } catch { /* the choice lasts until reload */ } };
  const eye: Eye = view === 'compare' ? 'left' : view;
  const fail = (message: string) => ctx.photos.ui.notify({ id: 'recordings-error', title: 'Recordings', message, tone: 'warn' });
  const save = (which: Eye) => saveAs(`${item.title}-${stereo ? which : 'photo'}.png`, () => eyeBlob(photo, src, which)).catch(error => fail((error as Error).message));
  // Compare copies the left eye: it is the picture under the divider and the eye every tile shows.
  const copy = async (button: HTMLButtonElement) => {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': eyeBlob(photo, src, eye) })]); showCopied(button, true); }
    catch { showCopied(button, false); }
  };
  const menu: MenuRow[] = stereo ? [{ label: 'Save left eye…', run: () => void save('left') }, { label: 'Save right eye…', run: () => void save('right') }] : [{ label: 'Save…', run: () => void save('left') }];
  return (
    <Viewer item={item} place={place} onStep={onStep} onClose={onClose} eyes={stereo ? { view, onView: setView } : undefined} onCopy={broken ? undefined : button => void copy(button)} menu={broken ? undefined : menu} onDelete={onDelete}>
      {broken ? <EmptyState variant="plain">Cannot be shown</EmptyState>
        : stereo && view === 'compare'
          ? <Wipe photo={photo} wipe={wipe} onWipe={setWipe}><Frame photo={photo} src={src} eye="left" onBroken={() => setBroken(true)} /><Frame photo={photo} src={src} eye="right" className="cp-wipe-over" onBroken={() => setBroken(true)} /></Wipe>
          : <Frame photo={photo} src={src} eye={stereo ? eye : 'left'} onBroken={() => setBroken(true)} />}
    </Viewer>
  );
}

/** In and Out stay this far apart, so a trimmed take always has something to play. */
const MIN_SPAN_MS = 100;

/** How often the timeline and the time are told the position while a take plays; the canvas itself draws every display frame. */
const SHOW_MS = 80;
const REPEAT_KEY = 'panel.recordingRepeat';
/** Repeat is on until it is turned off, and the choice holds for every recording, as the eye choice does. */
function useRepeat(): [boolean, () => void] {
  const [repeat, setRepeat] = useState(() => { try { return localStorage.getItem(REPEAT_KEY) !== 'off'; } catch { return true; } });
  const toggle = () => { const next = !repeat; setRepeat(next); try { localStorage.setItem(REPEAT_KEY, next ? 'on' : 'off'); } catch { /* the choice lasts until reload */ } };
  return [repeat, toggle];
}

function HandsViewer({ ctx, item, place, onStep, onClose, onReveal, onDelete }: FormatViewerProps) {
  const take = item.take!, table = useFrameTable(ctx.hands, take), still = useStill(ctx.hands, take);
  // Until the frames arrive the saved still stands in on the same canvas with the take's own framing, so the picture does not move when they do.
  const preview = useMemo(() => still ? stillTable(still, take.duration * 1000) : null, [still, take.duration]);
  const scene = table ?? (table === null ? null : preview);
  const length = table?.durationMs ?? take.duration * 1000;
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(false);
  const [span, setSpan] = useState<[number, number]>([take.in * 1000, take.out * 1000]);
  const [repeat, toggleRepeat] = useRepeat();
  const position = useRef(0), bounds = useRef(span), looping = useRef(repeat); bounds.current = span; looping.current = repeat;
  // The canvas draws from the position ref every display frame; React only hears of the position a few times a second, for
  // the timeline and the time, so a playing take renders no component per frame.
  const canvas = useRef<HTMLCanvasElement>(null), drawer = useRef<((ms: number) => void) | null>(null);
  const moveTo = (ms: number) => { position.current = ms; setAt(ms); drawer.current?.(ms); };
  useEffect(() => {
    const element = canvas.current;
    if (!element || !scene?.count) return;
    const table = scene, context = element.getContext('2d')!, framing = table.view, pose = newPose(table);
    let hint = 0, width = 0, height = 0;
    const style = getComputedStyle(element), colors = { line: style.getPropertyValue('--ds-interactive').trim() || '#3b82f6', joint: style.getPropertyValue('--ds-text-primary').trim() || '#e5e7eb' };
    const draw = (ms: number) => {
      hint = poseAt(table, ms, pose, hint);
      // A take whose frames hold no hand has no framing and nothing to draw: its stage is named for what it shows.
      if (!width) return;
      const { joints, checksum } = framing ? drawPose(context, table, pose, framing, width, height, colors) : { joints: 0, checksum: 0 }, label = joints ? 'Hand skeleton' : 'No hand visible';
      element.dataset.pose = checksum.toFixed(2);
      if (element.ariaLabel !== label) element.ariaLabel = label;
    };
    const fit = new ResizeObserver(([entry]) => {
      const box = entry.contentBoxSize[0], scale = window.devicePixelRatio || 1;
      width = element.width = Math.max(1, Math.round(box.inlineSize * scale)); height = element.height = Math.max(1, Math.round(box.blockSize * scale));
      draw(position.current);
    });
    fit.observe(element); drawer.current = draw;
    return () => { fit.disconnect(); drawer.current = null; };
  }, [scene]);
  // A take opens playing from In; a later read of the same take leaves playback as it is.
  const opened = useRef(false);
  useEffect(() => { if (!table || opened.current) return; opened.current = true; if (table.count) { moveTo(bounds.current[0]); setPlaying(true); } }, [table]);
  // Play runs from In to Out. At Out it goes on from In while Repeat is on, and otherwise stops there.
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(), shown = last, handle = 0;
    const tick = (now: number) => {
      const [start, end] = bounds.current, next = position.current + now - last; last = now;
      if (next < end) { position.current = next; drawer.current?.(next); if (now - shown >= SHOW_MS) { shown = now; setAt(next); } }
      else if (looping.current) moveTo(start);
      else { moveTo(end); setPlaying(false); return; }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(handle); setAt(position.current); };
  }, [playing]);
  const fail = (error: unknown) => ctx.hands.ui.notify({ id: 'recordings-error', title: 'Recordings', message: (error as Error).message || 'Could not save In and Out', tone: 'warn' });
  // A drag moves In or Out many times a second, and each save changes the take's revision. One save runs at a time with
  // the revision the last one returned, and only the newest range waits behind it.
  const saving = useRef({ revision: take.revision, busy: false, next: null as [number, number] | null });
  const save = async () => {
    const queue = saving.current;
    if (queue.busy || !queue.next) return;
    const [start, end] = queue.next; queue.next = null; queue.busy = true;
    try {
      const saved = await ctx.hands.request('range', { method: 'POST', body: { id: take.id, revision: queue.revision, in: start / 1000, out: end / 1000 } });
      if (saved?.revision) {
        queue.revision = saved.revision;
        // The drawer's copy takes the new revision at once, so a Delete right after this save does not name the old one.
        ctx.store.set({ takes: ctx.store.get().takes.map(each => each.id === take.id ? { ...each, in: start / 1000, out: end / 1000, revision: saved.revision } : each) });
      }
    }
    catch (error) { fail(error); }
    finally { queue.busy = false; void save(); }
  };
  const edge = (which: 'in' | 'out', ms: number) => {
    const [start, end] = bounds.current;
    const next: [number, number] = which === 'in' ? [Math.max(0, Math.min(ms, end - MIN_SPAN_MS)), end] : [start, Math.min(length, Math.max(ms, start + MIN_SPAN_MS))];
    if (next[0] === start && next[1] === end) return;
    bounds.current = next; setSpan(next); saving.current.next = next; void save();
  };
  const toggle = () => { if (!playing && (position.current >= span[1] || position.current < span[0])) moveTo(span[0]); setPlaying(value => !value); };
  const readable = !!table?.count;
  return (
    <Viewer item={item} place={place} onStep={onStep} onClose={onClose} onReveal={onReveal} onDelete={onDelete}
      transport={{ playing, onToggle: toggle, repeat, onRepeat: toggleRepeat, at, length, step: 50, onSeek: ms => { setPlaying(false); moveTo(ms); }, range: { in: span[0], out: span[1], onChange: edge }, disabled: !readable }}>
      {table === null ? <EmptyState variant="plain">Cannot be played</EmptyState> : scene ? <canvas className="rec-skeleton" ref={canvas} role="img" aria-label={scene.count ? 'Hand skeleton' : 'No hand visible'} /> : null}
    </Viewer>
  );
}

function Panel({ ctx, center }: { ctx: Context; center: HTMLElement }) {
  const state = useStore(ctx.store);
  const [open, setOpen] = useState<string | null>(null);
  // The tile drawn as selected: the open recording, and after its viewer closes the one opened last, until another opens.
  const [current, setCurrent] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ item: Item; at: { x: number; y: number } } | null>(null);
  const [arrived, setArrived] = useState(0);
  const all = useMemo(() => itemsOf(state), [state.photos, state.videos, state.takes, state.deleted]);
  const shown = useMemo(() => filtered(all, state.platform, state.format), [all, state.platform, state.format]);
  const index = open ? shown.findIndex(item => item.key === open) : -1;
  const item = index >= 0 ? shown[index] : null;
  useEffect(() => { if (open && index < 0) setOpen(null); }, [open, index]);
  const host = (target: Item) => target.photo || target.video ? ctx.photos : ctx.hands;
  const fail = (message: string) => ctx.photos.ui.notify({ id: 'recordings-error', title: 'Recordings', message, tone: 'warn' });
  // The Recorder's library refuses a change while another holds its lock, so deletions are sent one after another. The
  // tiles do not wait for that: each leaves the moment its Delete is confirmed.
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef({ open, shown }); latest.current = { open, shown };
  const remove = async (target: Item) => {
    if (!await host(target).ui.confirm({ title: `Delete ${FORMAT_LABELS[target.type].toLowerCase()}`, message: target.title, ok: 'Delete', danger: true })) return;
    if (ctx.store.get().deleted.includes(target.key)) return;
    // A viewer showing it moves on at once: to the next recording, or the previous one after the last, or it closes.
    const { open: viewing, shown: listed } = latest.current;
    if (viewing === target.key) {
      const at = listed.findIndex(each => each.key === target.key), next = listed[at + 1] ?? listed[at - 1];
      if (next) show(next.key); else setOpen(null);
    }
    const hidden = (on: boolean) => { const { deleted } = ctx.store.get(); ctx.store.set({ deleted: on ? [...deleted, target.key] : deleted.filter(key => key !== target.key) }); };
    hidden(true);
    // The Recorder deletes a take only at the revision it last listed; a poll or a range save may have renewed it while this one waited.
    const body = () => target.take ? { id: target.take.id, revision: ctx.store.get().takes.find(take => take.id === target.take!.id)?.revision ?? target.take.revision } : { id: target.video?.id ?? target.photo!.id, kind: target.video ? 'video' : 'photo' };
    const request = sending.current.then(() => host(target).request('delete', { method: 'POST', body: body() }));
    sending.current = request.catch(() => {});
    try { await request; } catch (error) {
      // A 404 means its file is already gone, as when its folder was removed outside the panel: the tile stays away.
      if ((error as { status?: number }).status === 404) return;
      hidden(false); fail(`Could not delete ${target.title}: ${(error as Error).message}`);
    }
  };
  // Photos, videos and takes open through the one route: the panel finds the file of a listed recording and opens its folder with it selected.
  const reveal = async (target: Item) => { try { await ctx.photos.request('open-folder', { method: 'POST', body: target.take ? { take: target.take.id } : { id: target.photo?.id ?? target.video?.id ?? '', kind: target.video ? 'video' : 'photo' } }); } catch (error) { fail((error as Error).message); } };
  const show = (key: string, arrow = 0) => { setArrived(arrow); setOpen(key); setCurrent(key); };
  const step = (by: number, arrow = false) => show(shown[Math.min(shown.length - 1, Math.max(0, index + by))].key, arrow ? by : 0);
  const place: Place = { index, total: shown.length, arrived };
  return <>
    {createPortal(<>
      <Select compact name="recordings-platform" value={state.platform} options={['all', ...PLATFORMS, 'unknown']} labels={PLATFORM_LABELS} buttonAttributes={{ 'aria-label': 'Platform' }} onChange={value => ctx.store.set({ platform: value })} />
      <Select compact name="recordings-format" value={state.format} options={['all', 'photo', 'video', 'hands']} labels={FORMAT_LABELS} buttonAttributes={{ 'aria-label': 'Format' }} onChange={value => ctx.store.set({ format: value })} />
    </>, center)}
    <div className="shots">
      {shown.length === 0
        ? <EmptyState variant="plain">{all.length === 0 ? 'No recordings yet.' : 'No recordings match these filters.'}</EmptyState>
        : <Grid columns="fill" minWidth={200}>{shown.map(next => <Tile key={next.key} item={next} ctx={ctx} current={next.key === current} onOpen={() => show(next.key)} onMenu={event => { event.preventDefault(); setMenu({ item: next, at: { x: event.clientX, y: event.clientY } }); }} />)}</Grid>}
    </div>
    <ContextMenu label="Recording actions" at={menu?.at ?? null} onClose={() => setMenu(null)}>
      <MenuItem onClick={() => { const target = menu!.item; setMenu(null); void reveal(target); }}>Show in folder</MenuItem>
      <MenuItem tone="danger" onClick={() => { const target = menu!.item; setMenu(null); void remove(target); }}>Delete</MenuItem>
    </ContextMenu>
    {item?.photo ? <PhotoViewer key={item.key} ctx={ctx} item={item} place={place} onStep={step} onClose={() => setOpen(null)} onDelete={() => void remove(item)} /> : null}
    {item?.video ? <VideoViewer key={item.key} ctx={ctx} item={item} place={place} onStep={step} onClose={() => setOpen(null)} onDelete={() => void remove(item)} /> : null}
    {item?.take ? <HandsViewer key={item.key} ctx={ctx} item={item} place={place} onStep={step} onClose={() => setOpen(null)} onReveal={() => void reveal(item)} onDelete={() => void remove(item)} /> : null}
  </>;
}

/** The capture button of one run bar: one press takes a photo (or starts and stops Hands); a right-click, the menu key or a touch-hold picks the mode. */
/** While a Debug Tests run is active its report notes each capture under the step it happened in; with no run active the panel answers 409 and nothing is noted. */
/** The icon of each kind the capture button takes: on the button, and at the start of the kind's row in its menu. */
const CAPTURE_ICONS = { photo: 'camera', video: 'video-camera', hands: 'hand-filled' } as const satisfies Record<string, XrbIconName>;
const noteCapture = (kind: 'photo' | 'video' | 'hands') => fetch('/api/debug/tests/capture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind }) }).catch(() => {});

function Slot({ ctx, host, setStatus }: { ctx: Context; host: RunControlHost | null; setStatus?(status: { recordingMs: number } | { saving: true } | { text: string } | null): void }) {
  const state = useStore(ctx.store);
  const [mode, setModeState] = useState(ctx.choice.mode);
  const setMode = (next: CaptureChoice['mode']) => { ctx.choice.mode = next; setModeState(next); };
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  // The press whose request is still out: starting or stopping a take or a clip, or taking a photo.
  const [pending, setPending] = useState<'start' | 'vstart' | 'stop' | 'photo' | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null), held = useRef(false);
  const capture = state.handsCapture, take = liveTake(capture), clip = state.video, clipRecording = clip?.phase === 'recording';
  const recording = !!take || clipRecording || pending === 'start';
  const clipSaving = clip?.phase === 'stopping' || clip?.phase === 'saving';
  const saving = capture?.phase === 'saving' || pending === 'stop' || pending === 'photo' || clipSaving, counting = clipRecording || (capture?.phase === 'recording' && !take?.paused);
  // Hands is offered on its own: a run that also takes Mouse input still records Hands when only Hands is chosen.
  const target = capture?.targets.find(t => t.groups ? t.groups.hands === '' : t.eligible);
  // The poll reports elapsed time every 2 s; between polls the clock runs from the last reading so the status counts each second.
  // The reading is updated in an effect, after the render that first sees a new take or clip: that render must not extend the previous reading's age onto it, so the reading names its id.
  const reading = useRef({ at: Date.now(), ms: 0, id: '' }), [, tick] = useState(0);
  const readingId = take?.id ?? (clipRecording ? clip!.id ?? '' : '');
  useEffect(() => { reading.current = { at: Date.now(), ms: clipRecording ? clip!.elapsedMs : take?.elapsedMs ?? 0, id: readingId }; }, [readingId, take?.elapsedMs, clipRecording, clip?.elapsedMs]);
  useEffect(() => { if (!counting) return; const timer = setInterval(() => tick(n => n + 1), 500); return () => clearInterval(timer); }, [counting]);
  // Readings reach the page after varying delays, so a fresh one can land a little behind the running estimate: within a take the shown time never steps back.
  const shown = useRef({ id: '', ms: 0 });
  if (shown.current.id !== readingId) shown.current = { id: readingId, ms: 0 };
  const current = reading.current.id === readingId;
  shown.current.ms = Math.max(shown.current.ms, Math.min(take?.maxMs ?? Infinity, current ? reading.current.ms + (counting ? Date.now() - reading.current.at : 0) : clipRecording ? clip!.elapsedMs : take?.elapsedMs ?? 0));
  const second = Math.floor(shown.current.ms / 1000);
  useEffect(() => { setStatus?.(clip?.phase === 'starting' || (pending === 'vstart' && !clipRecording && !clipSaving) ? { text: 'Starting' } : clip?.phase === 'stopping' ? { text: 'Stopping' } : saving ? { saving: true } : recording ? { recordingMs: second * 1000 } : null); }, [recording, saving, second, clip?.phase, pending]);
  // A new run starts on Photo: the run control host names its run, so the mode drops when a different run is named, not when availability or frames flicker.
  const follow = useRef<() => void>(() => {});
  useEffect(() => {
    follow.current = () => {
      if (!host) return;
      const { id } = runControlTarget(host), before = ctx.choice.seen.get(host);
      // A new run is only noted once it can reset the mode: while the old clip is still closing the reset waits and replays.
      if (before !== undefined && id !== null && id !== before.id && recordingRef.current) return;
      ctx.choice.seen.set(host, { id });
      if (before !== undefined && id !== null && id !== before.id) setMode('photo');
    };
    const run = () => follow.current();
    run(); host?.addEventListener('ds-run-target-changed', run);
    return () => host?.removeEventListener('ds-run-target-changed', run);
  }, [host]);
  useEffect(() => { if (!recording) follow.current(); }, [recording]);
  const recordingRef = useRef(false); recordingRef.current = recording;
  const videoOff = mode === 'video' && !clipRecording && !clip?.available;
  // While a run is live a button without a usable mode stays enabled, so its menu can be reached from the keyboard; with no run there is nothing to choose.
  const disabled = !!pending || capture?.phase === 'saving' || clip?.phase === 'starting' || clipSaving || (recording ? false : mode === 'video' ? !state.photoCapture.available : mode === 'photo' ? !state.photoCapture.available || state.photoCapture.busy : !target);
  const fail = (error: unknown) => ctx.photos.ui.notify({ id: 'recordings-error', title: 'Recordings', message: (error as Error).message || 'Could not capture', tone: 'warn' });
  const press = async () => {
    if (held.current) { held.current = false; return; }
    if (videoOff) { const r = buttonRef.current?.getBoundingClientRect(); if (r) openMenu(r.left, r.bottom); return; }
    const kind = take || clipRecording ? 'stop' : mode === 'photo' ? 'photo' : mode === 'video' ? 'vstart' : 'start';
    setPending(kind);
    try {
      if (kind === 'stop' && clipRecording) { await ctx.photos.request('video-stop', { method: 'POST', body: {} }); void noteCapture('video'); }
      else if (kind === 'stop') await ctx.hands.request('capture-stop', { method: 'POST', body: { takeId: take!.id } });
      else if (kind === 'photo') { ctx.addPhoto(await ctx.photos.request('capture', { method: 'POST', body: {} })); void noteCapture('photo'); }
      else if (kind === 'vstart') await ctx.photos.request('video-start', { method: 'POST', body: {} });
      else { await ctx.hands.request('capture-start', { method: 'POST', body: { commandId: crypto.randomUUID(), headerId: target!.headerId, targetEpoch: target!.targetEpoch, only: 'hands' } }); void noteCapture('hands'); }
      if (kind === 'vstart' || clipRecording) await ctx.refreshPhotos().catch(() => {});
      else if (kind !== 'photo') await ctx.refreshHands().catch(() => {});
    } catch (error) { fail(error); } finally {
      setPending(null);
      if (kind === 'photo') void ctx.refreshCapture().catch(() => {});
    }
  };
  const openMenu = (x: number, y: number) => { if (!recording) setMenu({ x, y }); };
  const hand = !(clipRecording || (mode === 'video' && !take)) && (!!take || mode === 'hands');
  const label = recording ? 'Stop recording' : videoOff ? 'Video unavailable, choose a capture mode' : mode === 'hands' ? 'Record hands' : mode === 'video' ? 'Record video' : 'Take photo';
  return <>
    <button type="button" className={`ds-run-button shot-camera${recording ? ' recorder-record' : ''}`} aria-label={label} aria-pressed={recording} aria-haspopup="menu" data-tooltip={label} disabled={disabled} ref={buttonRef} data-mode={mode} data-glyph={hand ? 'hand' : undefined} data-video-unavailable={videoOff || undefined}
      onClick={() => void press()}
      onContextMenu={event => { event.preventDefault(); const r = event.currentTarget.getBoundingClientRect(); openMenu(event.clientX || r.left, event.clientY || r.bottom); }}
      onKeyDown={event => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); const r = event.currentTarget.getBoundingClientRect(); openMenu(r.left, r.bottom); } }}
      onPointerDown={(event: ReactPointer<HTMLButtonElement>) => { if (event.pointerType !== 'touch') return; held.current = false; hold.current = setTimeout(() => { held.current = true; openMenu(event.clientX, event.clientY); }, 500); }}
      onPointerUp={() => { if (hold.current) clearTimeout(hold.current); }} onPointerCancel={() => { if (hold.current) clearTimeout(hold.current); }}>
      <Icon name={CAPTURE_ICONS[clipRecording || (mode === 'video' && !take) ? 'video' : hand ? 'hands' : 'photo']} />
    </button>
    <ContextMenu label="Capture" className="rec-capture-menu" at={menu} onClose={() => setMenu(null)}>
      <MenuItem checked={mode === 'photo'} onClick={() => { setMenu(null); setMode('photo'); }}><Icon name={CAPTURE_ICONS.photo} />Photo</MenuItem>
      <MenuItem checked={mode === 'video'} disabled={!clip?.available} onClick={() => { setMenu(null); setMode('video'); }}><Icon name={CAPTURE_ICONS.video} />Video</MenuItem>
      <MenuItem checked={mode === 'hands'} disabled={!target} onClick={() => { setMenu(null); setMode('hands'); }}><Icon name={CAPTURE_ICONS.hands} />Hands</MenuItem>
      {clip && !clip.available && clip.reason ? <p className="rec-menu-note" role="note">{clip.reason}</p> : null}
    </ContextMenu>
  </>;
}

export default {
  version: 1,
  /** `photos` is core's screenshot host, `hands` the Recorder's: one drawer reads both and neither needs the other's route. */
  async mount({ photos, hands }: { photos: Host; hands: Host }) {
    // The camera's size comes from this sheet, so the run bars get no camera before it has loaded: drawn earlier, it showed at
    // the full run bar icon size until the sheet arrived. A failed load still proceeds, with the unstyled camera.
    const sheet = document.createElement('link'), loaded = new Promise<void>(done => { sheet.onload = sheet.onerror = () => done(); });
    sheet.rel = 'stylesheet'; sheet.href = new URL('./recordings.css', import.meta.url).href; document.head.append(sheet);
    await loaded;
    const tab = hands.consoleTabs.register({ id: 'recordings', label: 'Recordings' });
    const base = createStore();
    const update = (patch: Partial<RecordingsState>) => {
      if (Object.entries(patch).some(([key, value]) => JSON.stringify(value) !== JSON.stringify(base.get()[key as keyof RecordingsState]))) base.set(patch);
    };
    const photoList = orderedReading<{ screenshots: Photo[]; videos: Video[]; video: RecordingsState['video'] }>(() => photos.request('list'), shots => update({ photos: shots.screenshots, videos: shots.videos, video: shots.video }));
    const handList = orderedReading<{ entries: Take[]; capture: HandsCapture }>(() => hands.request('state'), state => update({ takes: state.entries, handsCapture: state.capture }));
    const capture = orderedReading<PhotoCapture>(() => photos.request('state'), photoCapture => update({ photoCapture }));
    const ctx: Context = {
      photos, hands, store: base, choice: { mode: 'photo', seen: new WeakMap() },
      refreshPhotos: photoList.refresh, refreshHands: handList.refresh, refreshCapture: capture.refresh,
      addPhoto(photo) {
        photoList.supersede();
        base.set({ photos: [photo, ...base.get().photos.filter(entry => entry.id !== photo.id)] });
      },
    };
    const stopPanel = drawInto(tab.body, <Panel ctx={ctx} center={tab.center} />);
    // Each run bar gets a slot of its own; both the Apps bar and the header's control are live at once.
    hands.runControls.register((slot: { element: HTMLElement; setStatus?(status: unknown): void }) => {
      const mountPoint = document.createElement('span'); mountPoint.style.display = 'contents'; slot.element.replaceChildren(mountPoint);
      const stop = drawInto(mountPoint, <Slot ctx={ctx} host={slot.element.closest<RunControlHost>('[data-panel-run-control]') ?? slot.element} setStatus={slot.setStatus as never} />);
      return () => { stop(); mountPoint.remove(); };
    });
    // A launch or stop can change capture eligibility before either library can be read.
    document.addEventListener('ds-run-target-changed', () => void capture.refresh().catch(() => {}), { signal: photos.signal });
    photos.session.poll(capture.refresh, { interval: 2000 });
    photos.session.poll(photoList.refresh, { interval: 2000 });
    hands.session.poll(handList.refresh, { interval: 2000 });
    return () => { stopPanel(); sheet.remove(); };
  },
};
