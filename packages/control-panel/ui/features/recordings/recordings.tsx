// The Recordings drawer: photos and Hands takes in one newest-first grid, their full-window viewers, and the capture slot
// in the run bar. Core mounts it when the bundled Recorder is on; photos use core's /api/screenshots route and takes the
// Recorder's own route, each through an extension host.
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointer } from 'react';
import { createPortal } from 'react-dom';
import { Badge, Button, Grid, Icon, IconButton, Media, MediaCard, Segmented, SegmentedButton, Select, Slider } from '../../design-system/components/index.ts';
import { ContextMenu, EmptyState, MenuItem, Popover } from '../../design-system/composites/index.ts';
import { drawInto } from '../../design-system/components/draw.tsx';
import { showCopyStatus } from '../../design-system/enhancers/job-log.js';
import { FORMAT_LABELS, PLATFORMS, PLATFORM_LABELS, clock, createStore, filtered, itemsOf, photoDetail, photoFact, useStore, type Item, type Photo, type Store, type Take } from './model.ts';

type Eye = 'left' | 'right';
type View = Eye | 'compare';
// The extension host is a frozen object of functions built in panel-extensions.js; it has no type declaration.
type Host = any;
/** A joint a WebXR page reported as invalid is null; it is neither drawn nor given a position. */
interface Skeleton { durationMs: number; bones: number[][]; frames: { t: number; hands: { handedness: string; k: (number[] | null)[]; s: number }[] }[]; poster: number | null }
interface Context { photos: Host; hands: Host; store: Store; refresh(): Promise<void> }

const EYE_KEY = 'panel.screenshotEye';
const stamp = (at: number) => new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const ratio = (photo: Photo) => `${photo.layout === 'sbs' ? photo.width / 2 : photo.width} / ${photo.height}`;
const storedEye = (): Eye => { try { return localStorage.getItem(EYE_KEY) === 'right' ? 'right' : 'left'; } catch { return 'left'; } };
/** Every drawer tile shares one ratio; a capture of another shape is cropped to it, as in the design prototype. */
const TILE_RATIO = '16 / 9';
const typeIcon = { photo: 'camera', hands: 'hand', input: 'video-camera' } as const;

/** The viewer's own image for one eye; a stereo capture holds both side by side and one half shows through the frame. */
/** Source columns of the eye's inner edge that stay out of view: the filter blends the other eye into them. */
const EYE_CROP_PX = 1.5;
function eyeCrop(photo: Photo): React.CSSProperties {
  const half = photo.width / 2;
  return { ['--eye-width' as string]: `${200 * half / (half - EYE_CROP_PX)}%`, ['--eye-shift' as string]: `${-100 * (half + EYE_CROP_PX) / (half - EYE_CROP_PX)}%` };
}
function Frame({ photo, src, eye, className, ...rest }: { photo: Photo; src: string; eye: Eye; className?: string } & Record<string, unknown>) {
  return <Media className={className ? `shot-frame ${className}` : 'shot-frame'} data-layout={photo.layout} data-eye={eye} style={{ aspectRatio: ratio(photo) }} {...rest}><img src={src} alt="" draggable={false} style={photo.layout === 'sbs' ? eyeCrop(photo) : undefined} /></Media>;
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

function useSkeleton(host: Host | null, take: Take): Skeleton | null | undefined {
  const [value, setValue] = useState<Skeleton | null | undefined>(undefined);
  useEffect(() => {
    let live = true; setValue(undefined);
    if (!host) return;
    host.request('skeleton', { method: 'POST', body: { id: take.id } }).then((next: Skeleton) => { if (live) setValue(next); }, () => { if (live) setValue(null); });
    return () => { live = false; };
  }, [host, take.id, take.revision]);
  return value;
}

function Tile({ item, ctx, current, onOpen, onMenu }: { item: Item; ctx: Context; current: boolean; onOpen(): void; onMenu(event: MouseEvent): void }) {
  const skeleton = useSkeleton(item.take ? ctx.hands : null, item.take ?? ({ id: '', revision: '' } as Take));
  const [broken, setBroken] = useState(false);
  const photo = item.photo;
  const picture = photo
    ? broken ? null : <img className="rec-eye" data-layout={photo.layout} src={ctx.photos.assetUrl(`image?id=${photo.id}`)} alt="" draggable={false} style={photo.layout === 'sbs' ? eyeCrop(photo) : undefined} onError={() => setBroken(true)} />
    : skeleton && skeleton.poster !== null ? <Pose skeleton={skeleton} index={skeleton.poster} /> : null;
  return <MediaCard current={current} onClick={onOpen} onContextMenu={onMenu} aria-label={`${item.title}, ${PLATFORM_LABELS[item.platform]}, ${FORMAT_LABELS[item.type]}`} title={photo ? photoDetail(photo) : undefined}
    ratio={TILE_RATIO} picture={picture} empty={photo && broken ? 'Cannot be shown' : undefined}
    marks={<>{item.stereo ? <span role="img" aria-label="Stereo"><Icon name="stereo" /></span> : null}<Icon name={typeIcon[item.type]} /></>}
    name={item.title} meta={PLATFORM_LABELS[item.platform]} />;
}

/** The viewer's three-dot menu is the shared Popover: a ContextMenu opened by a left click is closed again by the Apps page's document-wide click handler. */
function ActionMenu({ onSave, saveLabels }: { onSave(eye: Eye): void; saveLabels: { eye: Eye; label: string }[] }) {
  return <Popover icon="more-vertical" label="More actions" menuLabel="Viewer actions">
    {close => saveLabels.map(save => <MenuItem key={save.eye} onClick={() => { close(); onSave(save.eye); }}>{save.label}</MenuItem>)}
  </Popover>;
}

/** Where the open recording sits among those shown; `arrived` is the arrow (-1 or 1) that opened it, so the new viewer keeps focus on that arrow. */
interface Place { index: number; total: number; arrived: number }

function Viewer({ label, fact, title, platform, controls, actions, onClose, onStep, children, place }: { label: string; fact?: string; title: string; platform: string; controls?: React.ReactNode; actions?: React.ReactNode; onClose(): void; onStep(by: number, arrow?: boolean): void; children: React.ReactNode; place: Place }) {
  const arrows = useRef<HTMLDivElement>(null);
  // Each recording opens a viewer of its own, so focus would leave the arrow pressed; at the last or first item that arrow is off and the other takes focus.
  useEffect(() => { if (place.arrived) (arrows.current?.querySelector<HTMLButtonElement>(`[data-step="${place.arrived}"]:not(:disabled)`) ?? arrows.current?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus(); }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.matches?.('input')) return;
      if (event.key === 'ArrowLeft') onStep(-1); else if (event.key === 'ArrowRight') onStep(1); else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onStep]);
  return (
    <dialog className="ds-dialog shot-viewer" aria-label={label} ref={element => { if (element && !element.open) element.showModal(); }} onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="shot-bar">
        <div className="shot-title"><span><strong>{title}</strong><Badge>{PLATFORM_LABELS[platform]}</Badge></span>{fact ? <span className="shot-meta">{fact}</span> : null}</div>
        <div>{controls}</div>
        <div className="shot-actions">{actions}<IconButton icon="close" label="Close" onClick={onClose} /></div>
      </div>
      <div className="shot-stage">{children}</div>
      <div className="shot-nav" ref={arrows}>
        <IconButton icon="chevron-left" label="Previous recording" data-step="-1" disabled={place.index <= 0} onClick={() => onStep(-1, true)} />
        <span className="shot-count">{place.index + 1} of {place.total}</span>
        <IconButton icon="chevron-right" label="Next recording" data-step="1" disabled={place.index >= place.total - 1} onClick={() => onStep(1, true)} />
      </div>
    </dialog>
  );
}

function PhotoViewer({ ctx, item, place, onStep, onClose }: { ctx: Context; item: Item; place: Place; onStep(by: number, arrow?: boolean): void; onClose(): void }) {
  const photo = item.photo!, stereo = photo.layout === 'sbs', src = ctx.photos.assetUrl(`image?id=${photo.id}`);
  const [view, setViewState] = useState<View>(storedEye);
  const [wipe, setWipe] = useState(50);
  const setView = (value: View) => { setViewState(value); if (value !== 'compare') try { localStorage.setItem(EYE_KEY, value); } catch { /* the choice lasts until reload */ } };
  const eye: Eye = view === 'compare' ? 'left' : view;
  const fail = (message: string) => ctx.photos.ui.notify({ id: 'recordings-error', title: 'Recordings', message, tone: 'warn' });
  const save = async (which: Eye) => { try { download(await eyeBlob(photo, src, which), `${item.title}-${stereo ? which : 'photo'}.png`); } catch (error) { fail((error as Error).message); } };
  // Compare copies the left eye: it is the picture under the divider and the eye every tile shows.
  const copy = async (button: HTMLButtonElement) => {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': eyeBlob(photo, src, eye) })]); showCopyStatus(button, true); }
    catch { showCopyStatus(button, false); }
  };
  return (
    <Viewer label={photoDetail(photo)} fact={photoFact(photo)} title={item.title} platform={item.platform} place={place} onClose={onClose} onStep={onStep}
      controls={stereo ? <Segmented label="View"><SegmentedButton selected={view === 'left'} onClick={() => setView('left')}>Left</SegmentedButton><SegmentedButton selected={view === 'right'} onClick={() => setView('right')}>Right</SegmentedButton><SegmentedButton selected={view === 'compare'} onClick={() => setView('compare')}>Compare</SegmentedButton></Segmented> : null}
      actions={<><IconButton icon="copy" label="Copy image" onClick={event => void copy(event.currentTarget)} /><ActionMenu onSave={save} saveLabels={stereo ? [{ eye: 'left', label: 'Save left eye' }, { eye: 'right', label: 'Save right eye' }] : [{ eye: 'left', label: 'Save' }]} /></>}>
      {view === 'compare'
        ? <div className="cp-wipe" style={{ ['--wipe' as string]: `${wipe}%`, aspectRatio: ratio(photo) }}>
          <Frame photo={photo} src={src} eye="left" />
          <Frame photo={photo} src={src} eye="right" className="cp-wipe-over" />
          <span className="cp-wipe-tag" data-side="left">Left eye</span><span className="cp-wipe-tag" data-side="right">Right eye</span>
          <span className="cp-wipe-line" aria-hidden="true" />
          <Slider className="cp-wipe-slider" min={0} max={100} step={1} value={wipe} aria-label="Compare divider" onChange={event => setWipe(Number(event.target.value))} />
        </div>
        : <Frame photo={photo} src={src} eye={eye} />}
    </Viewer>
  );
}

function HandsViewer({ ctx, item, place, onStep, onClose }: { ctx: Context; item: Item; place: Place; onStep(by: number, arrow?: boolean): void; onClose(): void }) {
  const take = item.take!, skeleton = useSkeleton(ctx.hands, take), state = useStore(ctx.store);
  const [index, setIndex] = useState(0), [playing, setPlaying] = useState(false);
  const [span, setSpan] = useState<[number, number]>([take.in, take.out]);
  const frames = skeleton?.frames ?? [];
  useEffect(() => { if (skeleton?.poster != null) setIndex(skeleton.poster); }, [skeleton]);
  useEffect(() => {
    if (!playing || !frames.length) return;
    const timer = setInterval(() => setIndex(i => i + 1 >= frames.length ? (setPlaying(false), i) : i + 1), Math.max(40, (take.duration || 1000) / Math.max(1, frames.length)));
    return () => clearInterval(timer);
  }, [playing, frames.length, take.duration]);
  const live = state.playback?.selected?.id === take.id && state.playback.phase !== 'idle';
  // A WebXR page's joints replay in this viewer only: no running app can take them as input.
  const webxr = !!take.kinds?.includes('webxr-hands');
  const fail = (error: unknown) => ctx.hands.ui.notify({ id: 'recordings-error', title: 'Recordings', message: (error as Error).message || 'Could not reach the running app', tone: 'warn' });
  const replay = async () => {
    try {
      await ctx.hands.request('select', { method: 'POST', body: { id: take.id, revision: take.revision } });
      await ctx.hands.request('play', { method: 'POST', body: { id: take.id, revision: take.revision } });
    } catch (error) { fail(error); }
  };
  const stop = async () => { try { await ctx.hands.request('stop', { method: 'POST', body: {} }); } catch (error) { fail(error); } };
  const range = (which: 0 | 1, ms: number) => {
    const next: [number, number] = which === 0 ? [Math.min(ms, span[1]), span[1]] : [span[0], Math.max(ms, span[0])];
    setSpan(next); void ctx.hands.request('range', { method: 'POST', body: { id: take.id, revision: take.revision, in: next[0], out: next[1] } }).catch(fail);
  };
  const seek = (ms: number) => void ctx.hands.request('seek', { method: 'POST', body: { id: take.id, revision: take.revision, positionMs: ms } }).catch(fail);
  const phase = live ? state.playback!.phase : null;
  const t = live ? state.playback!.positionMs ?? 0 : frames[index]?.t ?? 0;
  return (
    <Viewer label="Hands" title={item.title} platform={item.platform} place={place} onClose={onClose} onStep={onStep}>
      <div className="rec-hands">
        <Media className="shot-frame rec-poster rec-stage" style={{ aspectRatio: '16 / 9' }}>{skeleton ? <Pose skeleton={skeleton} index={index} /> : null}</Media>
        {skeleton === null ? <span className="rec-note">This take's skeleton could not be read.</span> : null}
        <div className="rec-transport">
          <Button className="rec-play" disabled={!frames.length} onClick={() => setPlaying(p => !p)}><Icon name={playing ? 'pause' : 'play'} size="sm" />{playing ? 'Pause' : 'Play'}</Button>
          {live
            ? <Slider min={span[0] * 1000} max={span[1] * 1000} step={50} value={Math.min(span[1] * 1000, Math.max(span[0] * 1000, t))} aria-label="Position" onChange={event => seek(Number(event.target.value))} />
            : <Slider min={0} max={Math.max(0, frames.length - 1)} step={1} value={index} aria-label="Position" disabled={!frames.length} onChange={event => { setPlaying(false); setIndex(Number(event.target.value)); }} />}
          <span className="rec-time">{clock(t)} / {clock(skeleton?.durationMs ?? take.duration)}</span>
        </div>
        {phase ? <span className="rec-note" role="status">{phase === 'awaiting-live-resync' ? 'Replay ended; waiting for live input to resume' : phase === 'paused' ? 'Paused in the running app' : phase === 'realtime' ? 'Live input has resumed' : 'Replaying in the running app'}</span> : null}
        <div className="rec-range">
          <label>In<Slider min={0} max={take.duration} step={0.1} value={span[0]} aria-label="In" onChange={event => range(0, Number(event.target.value))} /></label>
          <label>Out<Slider min={0} max={take.duration} step={0.1} value={span[1]} aria-label="Out" onChange={event => range(1, Number(event.target.value))} /></label>
        </div>
        <div className="rec-replay">
          <button type="button" className="ds-button" disabled={webxr || !state.playbackAvailable || state.handsCapture?.busy} title={state.playbackAvailable || webxr ? undefined : 'Start an eligible running app first'} onClick={() => void replay()}>Replay in running app</button>
          {webxr ? <span className="rec-note">Replay is unavailable: this take is from a Browser or Headset WebXR page, and no running app accepts WebXR hands as input. It plays in this viewer only.</span> : null}
          {live ? <button type="button" className="ds-button" onClick={() => void stop()}>Stop</button> : null}
        </div>
      </div>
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
  const all = useMemo(() => itemsOf(state), [state.photos, state.takes]);
  const shown = useMemo(() => filtered(all, state.platform, state.format), [all, state.platform, state.format]);
  const index = open ? shown.findIndex(item => item.key === open) : -1;
  const item = index >= 0 ? shown[index] : null;
  useEffect(() => { if (open && index < 0) setOpen(null); }, [open, index]);
  const host = (target: Item) => target.photo ? ctx.photos : ctx.hands;
  const fail = (message: string) => ctx.photos.ui.notify({ id: 'recordings-error', title: 'Recordings', message, tone: 'warn' });
  const remove = async (target: Item) => {
    if (!await host(target).ui.confirm({ title: `Delete ${FORMAT_LABELS[target.type].toLowerCase()}`, message: target.title, ok: 'Delete', danger: true })) return;
    try { await host(target).request('delete', { method: 'POST', body: { id: target.photo?.id ?? target.take!.id } }); if (open === target.key) setOpen(null); } catch (error) { fail((error as Error).message); }
  };
  const reveal = async (target: Item) => { try { await ctx.photos.request('open-folder', { method: 'POST', body: { id: target.photo?.id ?? '' } }); } catch (error) { fail((error as Error).message); } };
  const show = (key: string, arrow = 0) => { setArrived(arrow); setOpen(key); setCurrent(key); };
  const step = (by: number, arrow = false) => show(shown[Math.min(shown.length - 1, Math.max(0, index + by))].key, arrow ? by : 0);
  const place: Place = { index, total: shown.length, arrived };
  return <>
    {createPortal(<>
      <Select compact name="recordings-platform" value={state.platform} options={['all', ...PLATFORMS, 'unknown']} labels={PLATFORM_LABELS} buttonAttributes={{ 'aria-label': 'Platform' }} onChange={value => ctx.store.set({ platform: value })} />
      <Select compact name="recordings-format" value={state.format} options={['all', 'photo', 'hands']} labels={FORMAT_LABELS} buttonAttributes={{ 'aria-label': 'Format' }} onChange={value => ctx.store.set({ format: value })} />
    </>, center)}
    <div className="shots">
      {shown.length === 0
        ? <EmptyState variant="plain">{all.length === 0 ? 'No recordings yet.' : 'No recordings match these filters.'}</EmptyState>
        : <Grid columns="fill" minWidth={200}>{shown.map(next => <Tile key={next.key} item={next} ctx={ctx} current={next.key === current} onOpen={() => show(next.key)} onMenu={event => { event.preventDefault(); setMenu({ item: next, at: { x: event.clientX, y: event.clientY } }); }} />)}</Grid>}
    </div>
    <ContextMenu label="Recording actions" at={menu?.at ?? null} onClose={() => setMenu(null)}>
      {menu?.item.photo ? <MenuItem onClick={() => { const target = menu.item; setMenu(null); void reveal(target); }}>Show in folder</MenuItem> : null}
      <MenuItem tone="danger" onClick={() => { const target = menu!.item; setMenu(null); void remove(target); }}>Delete</MenuItem>
    </ContextMenu>
    {item?.photo ? <PhotoViewer key={item.key} ctx={ctx} item={item} place={place} onStep={step} onClose={() => setOpen(null)} /> : null}
    {item?.take ? <HandsViewer key={item.key} ctx={ctx} item={item} place={place} onStep={step} onClose={() => setOpen(null)} /> : null}
  </>;
}

/** The capture button of one run bar: one press takes a photo (or starts and stops Hands); a right-click, the menu key or a touch-hold picks the mode. */
/** While a Debug Tests run is active its report notes each capture under the step it happened in; with no run active the panel answers 409 and nothing is noted. */
const noteCapture = (kind: 'photo' | 'hands') => fetch('/api/debug/tests/capture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind }) }).catch(() => {});

function Slot({ ctx, setStatus }: { ctx: Context; setStatus?(status: { text: string; tone?: string } | null): void }) {
  const state = useStore(ctx.store);
  const [mode, setMode] = useState<'photo' | 'hands'>('photo');
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [taking, setTaking] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null), held = useRef(false);
  const capture = state.handsCapture, recording = !!capture?.take, saving = capture?.phase === 'saving';
  // Hands is offered on its own: a run that also takes Mouse input still records Hands when only Hands is chosen.
  const target = capture?.targets.find(t => t.groups ? t.groups.hands === '' : t.eligible);
  // The poll reports elapsed time every 2 s; between polls the clock runs from the last reading so the status counts each second.
  const reading = useRef({ at: Date.now(), ms: 0 }), [, tick] = useState(0);
  useEffect(() => { reading.current = { at: Date.now(), ms: capture?.take?.elapsedMs ?? 0 }; }, [capture?.take?.id, capture?.take?.elapsedMs]);
  useEffect(() => { if (!recording) return; const timer = setInterval(() => tick(n => n + 1), 500); return () => clearInterval(timer); }, [recording]);
  const elapsed = clock(reading.current.ms + (recording ? Date.now() - reading.current.at : 0));
  useEffect(() => { setStatus?.(recording ? { text: saving ? 'Saving' : `Recording ${elapsed}`, tone: 'recording' } : taking ? { text: 'Saving' } : null); }, [recording, saving, taking, elapsed]);
  const disabled = taking || saving || (mode === 'photo' ? !state.photoCapture.available || state.photoCapture.busy : !recording && !target);
  const fail = (error: unknown) => ctx.photos.ui.notify({ id: 'recordings-error', title: 'Recordings', message: (error as Error).message || 'Could not capture', tone: 'warn' });
  const press = async () => {
    if (held.current) { held.current = false; return; }
    setTaking(true);
    try {
      if (recording) { await ctx.hands.request('capture-stop', { method: 'POST', body: { takeId: capture!.take!.id } }); await ctx.refresh(); }
      else if (mode === 'photo') { await ctx.photos.request('capture', { method: 'POST', body: {} }); void noteCapture('photo'); await ctx.refresh(); }
      else { await ctx.hands.request('capture-start', { method: 'POST', body: { commandId: crypto.randomUUID(), headerId: target!.headerId, targetEpoch: target!.targetEpoch, only: 'hands' } }); void noteCapture('hands'); await ctx.refresh(); }
    } catch (error) { fail(error); } finally { setTaking(false); }
  };
  const openMenu = (x: number, y: number) => { if (!recording) setMenu({ x, y }); };
  const label = recording ? 'Stop recording' : mode === 'hands' ? 'Record hands' : 'Take photo';
  return <>
    <button type="button" className={`ds-run-button shot-camera${recording ? ' recorder-record' : ''}`} aria-label={label} aria-pressed={recording} aria-haspopup="menu" data-tooltip={label} disabled={disabled} data-mode={mode}
      onClick={() => void press()}
      onContextMenu={event => { event.preventDefault(); const r = event.currentTarget.getBoundingClientRect(); openMenu(event.clientX || r.left, event.clientY || r.bottom); }}
      onKeyDown={event => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); const r = event.currentTarget.getBoundingClientRect(); openMenu(r.left, r.bottom); } }}
      onPointerDown={(event: ReactPointer<HTMLButtonElement>) => { if (event.pointerType !== 'touch') return; held.current = false; hold.current = setTimeout(() => { held.current = true; openMenu(event.clientX, event.clientY); }, 500); }}
      onPointerUp={() => { if (hold.current) clearTimeout(hold.current); }} onPointerCancel={() => { if (hold.current) clearTimeout(hold.current); }}>
      <Icon name={recording || mode === 'hands' ? 'hand-filled' : 'camera'} />
    </button>
    <ContextMenu label="Capture" className="rec-capture-menu" at={menu} onClose={() => setMenu(null)}>
      <MenuItem checked={mode === 'photo'} onClick={() => { setMenu(null); setMode('photo'); }}>Photo</MenuItem>
      <MenuItem checked={mode === 'hands'} disabled={!target} onClick={() => { setMenu(null); setMode('hands'); }}>Hands</MenuItem>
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
    const ctx: Context = { photos, hands, store: base, refresh };
    async function refresh() {
      const [shots, state] = await Promise.all([photos.request('list').catch(() => null), hands.request('state').catch(() => null)]);
      const patch: Record<string, unknown> = {};
      if (shots) { patch.photos = shots.screenshots; patch.photoCapture = shots.capture; }
      if (state) { patch.takes = state.entries; patch.handsCapture = state.capture; patch.playback = state.playback; patch.playbackAvailable = state.playbackAvailable; }
      const next = { ...base.get(), ...patch };
      if (JSON.stringify([next.photos, next.photoCapture, next.takes, next.handsCapture, next.playback, next.playbackAvailable]) !== JSON.stringify([base.get().photos, base.get().photoCapture, base.get().takes, base.get().handsCapture, base.get().playback, base.get().playbackAvailable])) base.set(patch);
    }
    const stopPanel = drawInto(tab.body, <Panel ctx={ctx} center={tab.center} />);
    // Each run bar gets a slot of its own; both the Apps bar and the header's control are live at once.
    hands.runControls.register((slot: { element: HTMLElement; setStatus?(status: unknown): void }) => {
      const mountPoint = document.createElement('span'); mountPoint.style.display = 'contents'; slot.element.replaceChildren(mountPoint);
      const stop = drawInto(mountPoint, <Slot ctx={ctx} setStatus={slot.setStatus as never} />);
      return () => { stop(); mountPoint.remove(); };
    });
    await refresh();
    hands.session.poll(refresh, { interval: 2000 });
    return () => { stopPanel(); sheet.remove(); };
  },
};
