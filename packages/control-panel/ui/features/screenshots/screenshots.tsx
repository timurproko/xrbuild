// The Screenshots panel: the drawer tab with the tile grid, the full-window viewer with the eye switch and the camera
// in the run bar. It mounts through the same extension host a plugin gets, on core's /api/screenshots route.
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Badge, Grid, IconButton, Media, Segmented, SegmentedButton, Select } from '../../design-system/components/index.ts';
import { ContextMenu, EmptyState, MenuItem } from '../../design-system/composites/index.ts';
import { drawInto } from '../../design-system/components/draw.tsx';

interface Shot { id: string; app: string; appName: string; platform: string; layout: 'single' | 'sbs'; width: number; height: number; takenAt: number }
interface Capture { available: boolean; platform: string | null; busy: boolean }
type Eye = 'left' | 'right';
// The extension host is a frozen object of functions built in panel-extensions.js; it has no type declaration.
type Host = any;

const PLATFORMS = ['browser', 'desktop', 'station', 'headset'];
const LABELS: Record<string, string> = { all: 'All platforms', browser: 'Browser', desktop: 'Desktop', station: 'Station', headset: 'Headset' };
const EYE_KEY = 'panel.screenshotEye';
const EMPTY = 'No screenshots yet. Press the camera while an app runs.';

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const stamp = (at: number) => new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const ratio = (shot: Shot) => `${shot.layout === 'sbs' ? shot.width / 2 : shot.width} / ${shot.height}`;
const storedEye = (): Eye => { try { return localStorage.getItem(EYE_KEY) === 'right' ? 'right' : 'left'; } catch { return 'left'; } };

function Frame({ shot, src, eye }: { shot: Shot; src: string; eye: Eye }) {
  return <Media className="shot-frame" data-layout={shot.layout} data-eye={eye} style={{ aspectRatio: ratio(shot) }}><img src={src} alt="" draggable={false} /></Media>;
}

/** The chosen eye of a capture as a PNG for the clipboard: a stereo capture is cropped to one half. */
async function eyeBlob(shot: Shot, src: string, eye: Eye): Promise<Blob> {
  const image = new Image(); image.src = src; await image.decode();
  const width = shot.layout === 'sbs' ? Math.floor(image.naturalWidth / 2) : image.naturalWidth;
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = image.naturalHeight;
  canvas.getContext('2d')!.drawImage(image, shot.layout === 'sbs' && eye === 'right' ? width : 0, 0, width, image.naturalHeight, 0, 0, width, image.naturalHeight);
  return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the image')), 'image/png'));
}

function Viewer({ shots, index, eye, setEye, src, onStep, onClose, onCopy }: { shots: Shot[]; index: number; eye: Eye; setEye(eye: Eye): void; src(shot: Shot): string; onStep(by: number): void; onClose(): void; onCopy(shot: Shot): void }) {
  const shot = shots[index];
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') onStep(-1); else if (event.key === 'ArrowRight') onStep(1); else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onStep]);
  return (
    <dialog className="ds-dialog shot-viewer" aria-label="Screenshot" ref={element => { if (element && !element.open) element.showModal(); }} onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="shot-bar">
        <div className="shot-title">
          <span><strong>{shot.appName}</strong><Badge>{LABELS[shot.platform]}</Badge></span>
          <span className="shot-meta">{stamp(shot.takenAt)} · {shot.layout === 'sbs' ? `${shot.width / 2} × ${shot.height} per eye` : `${shot.width} × ${shot.height}`}</span>
        </div>
        {shot.layout === 'sbs'
          ? <Segmented label="Eye"><SegmentedButton selected={eye === 'left'} onClick={() => setEye('left')}>Left eye</SegmentedButton><SegmentedButton selected={eye === 'right'} onClick={() => setEye('right')}>Right eye</SegmentedButton></Segmented>
          : <span />}
        <div className="shot-actions">
          <IconButton icon="copy" label="Copy image" onClick={() => onCopy(shot)} />
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>
      </div>
      <div className="shot-stage">
        <Frame shot={shot} src={src(shot)} eye={eye} />
        {index > 0 ? <IconButton className="shot-nav" data-side="prev" icon="arrow-down" label="Previous screenshot" onClick={() => onStep(-1)} /> : null}
        {index < shots.length - 1 ? <IconButton className="shot-nav" data-side="next" icon="arrow-down" label="Next screenshot" onClick={() => onStep(1)} /> : null}
        <span className="shot-count">{index + 1} of {shots.length}</span>
      </div>
    </dialog>
  );
}

function Panel({ host, shots, filter, setFilter, center, src }: { host: Host; shots: Shot[]; filter: string; setFilter(value: string): void; center: HTMLElement; src(shot: Shot): string }) {
  const [eye, setEyeState] = useState<Eye>(storedEye);
  const [open, setOpen] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ shot: Shot; at: { x: number; y: number } } | null>(null);
  const shown = useMemo(() => filter === 'all' ? shots : shots.filter(shot => shot.platform === filter), [shots, filter]);
  const index = open ? shown.findIndex(shot => shot.id === open) : -1;
  const setEye = (value: Eye) => { setEyeState(value); try { localStorage.setItem(EYE_KEY, value); } catch { /* storage is off: the choice lasts until reload */ } };
  const fail = (message: string) => host.ui.notify({ id: 'screenshots-error', title: 'Screenshots', message, tone: 'warn' });
  const copy = async (shot: Shot) => {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': eyeBlob(shot, src(shot), eye) })]); host.ui.notify({ id: 'screenshots-copied', title: 'Image copied', tone: 'ok', timeoutMs: 2500 }); }
    catch (error) { fail((error as Error).message || 'Could not copy the image'); }
  };
  const remove = async (shot: Shot) => {
    if (!await host.ui.confirm({ title: 'Delete screenshot', message: `${shot.appName} · ${stamp(shot.takenAt)}`, ok: 'Delete', danger: true })) return;
    try { await host.request('delete', { method: 'POST', body: { id: shot.id } }); if (open === shot.id) setOpen(null); } catch (error) { fail((error as Error).message); }
  };
  const reveal = async (shot: Shot) => { try { await host.request('open-folder', { method: 'POST', body: { id: shot.id } }); } catch (error) { fail((error as Error).message); } };
  const choose = (event: MouseEvent, shot: Shot) => { event.preventDefault(); setMenu({ shot, at: { x: event.clientX, y: event.clientY } }); };
  useEffect(() => { if (open && index < 0) setOpen(null); }, [open, index]);
  return <>
    {createPortal(<Select compact name="screenshots-filter" value={filter} options={['all', ...PLATFORMS]} labels={LABELS} onChange={setFilter} />, center)}
    <div className="shots">
      {shown.length === 0
        ? <EmptyState>{EMPTY}</EmptyState>
        : <Grid columns="fill" minWidth={200}>{shown.map(shot =>
          <button type="button" key={shot.id} className="shot-tile" onClick={() => setOpen(shot.id)} onContextMenu={event => choose(event, shot)}>
            <Frame shot={shot} src={src(shot)} eye="left" />
            <span className="shot-line"><span className="shot-name">{shot.appName}</span><Badge>{LABELS[shot.platform]}</Badge><span className="shot-time">{clock(shot.takenAt)}</span></span>
          </button>)}</Grid>}
    </div>
    <ContextMenu label="Screenshot actions" at={menu?.at ?? null} onClose={() => setMenu(null)}>
      <MenuItem onClick={() => { const shot = menu!.shot; setMenu(null); void reveal(shot); }}>Show in folder</MenuItem>
      <MenuItem tone="danger" onClick={() => { const shot = menu!.shot; setMenu(null); void remove(shot); }}>Delete</MenuItem>
    </ContextMenu>
    {index >= 0 ? <Viewer shots={shown} index={index} eye={eye} setEye={setEye} src={src} onStep={by => setOpen(shown[Math.min(shown.length - 1, Math.max(0, index + by))].id)} onClose={() => setOpen(null)} onCopy={copy} /> : null}
  </>;
}

export default {
  version: 1,
  async mount(host: Host) {
    const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = new URL('./screenshots.css', import.meta.url).href; document.head.append(sheet);
    const tab = host.consoleTabs.register({ id: 'screenshots', label: 'Screenshots' });
    let shots: Shot[] = [], capture: Capture = { available: false, platform: null, busy: false }, filter = 'all', taking = false;
    let stopPanel = () => {};
    const draw = () => {
      stopPanel();
      stopPanel = drawInto(tab.body, <Panel host={host} shots={shots} filter={filter} setFilter={value => { filter = value; draw(); }} center={tab.center} src={shot => host.assetUrl(`image?id=${shot.id}`)} />);
    };

    const buttons = new Set<HTMLButtonElement>();
    const syncButton = () => { for (const button of buttons) button.disabled = !capture.available || capture.busy || taking; };
    const refresh = async () => {
      const next = await host.request('list');
      const changed = JSON.stringify(next.screenshots) !== JSON.stringify(shots);
      shots = next.screenshots; capture = next.capture; syncButton();
      if (changed) draw();
    };
    const take = async () => {
      taking = true; syncButton();
      try { await host.request('capture', { method: 'POST', body: {} }); await refresh(); }
      catch (error) { host.ui.notify({ id: 'screenshots-error', title: 'Screenshots', message: (error as Error).message || 'Could not take the screenshot', tone: 'warn' }); }
      finally { taking = false; syncButton(); }
    };
    // Each run control gets a camera of its own: the Apps run bar and the header's run control (the one shown on Plugins
    // and Settings) are both live, and one shared button would end up in whichever was mounted last, often the hidden one.
    // The run bar hides these buttons with the tab: the extension host follows the Panels checkbox.
    host.runControls.register((slot: { element: HTMLElement }) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'ds-run-button shot-camera'; button.setAttribute('aria-label', 'Take screenshot'); button.dataset.tooltip = 'Take screenshot';
      button.innerHTML = host.ui.iconSvg('camera');
      button.addEventListener('click', () => void take());
      buttons.add(button); syncButton();
      slot.element.replaceChildren(button);
      return () => { buttons.delete(button); button.remove(); };
    });
    draw();
    await refresh().catch(() => {});
    host.session.poll(refresh, { interval: 2000 });
    return () => { stopPanel(); sheet.remove(); for (const button of buttons) button.remove(); buttons.clear(); };
  },
};
