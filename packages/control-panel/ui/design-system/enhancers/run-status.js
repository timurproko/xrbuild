import { iconSvg } from './icons.js';

/** Shared capitalised lifecycle captions, like the header's Restart, Rebuild and Update; source names are formatted separately. */
export function lifecycleStatusLabel(phase, { startedMs = null, pageFps = null, paused = false } = {}) {
  if (paused && (phase === 'running' || phase === 'starting')) return 'Paused';
  if (phase === 'idle') return startedMs ? 'Stopped' : 'Ready';
  if (phase === 'starting' && pageFps != null) return 'Running';
  return ({ 'not-started': 'Ready', starting: 'Starting', waiting: 'Waiting', running: 'Running', 'no-hands': 'No hands', rejected: 'Dropped', paused: 'Paused', stalled: 'Stalled', stopping: 'Stopping', stopped: 'Stopped', failed: 'Failed', cleanup: 'Cleanup', occupied: 'Busy' })[phase] ?? 'Ready';
}

/** The run status tone from its lowercase lifecycle caption: live, busy, paused, stopping, warn, err or idle. */
export function runStatusTone(label){const text=String(label??'');return /^(running|no hands|waiting)\b/i.test(text)?'live':/^(starting|cleanup|queued|installing|preparing|compiling|building)\b/i.test(text)?'busy':/^stopping\b/i.test(text)?'stopping':/^failed\b/i.test(text)?'err':/^paused\b/i.test(text)?'paused':/^(busy|stalled|dropped)\b/i.test(text)?'warn':'idle';}

/** A recording's elapsed time as the run status counts it: 00:46, and 1:00:00 from an hour on. */
export function recordingCounter(ms){const total=Math.max(0,Math.floor(ms/1000)),hours=Math.floor(total/3600),pad=n=>String(n).padStart(2,'0'),rest=`${pad(Math.floor(total%3600/60))}:${pad(total%60)}`;return hours?`${hours}:${rest}`:rest;}

/** Writes a run control's status caption and tone; a detail such as the app or provider name is only in the hover text. */
export function setRunStatus(element,label,detail=''){
 const text=String(label??''),title=detail?`${text} · ${detail}`:text;
 let caption=element;
 if(element.classList.contains('ds-run-status')){
  caption=element.firstElementChild;
  if(!caption?.classList.contains('ds-run-status-text')){caption=element.ownerDocument.createElement('span');caption.className='ds-run-status-text';element.replaceChildren(caption);}
 }
 if(caption.textContent!==text)caption.textContent=text;
 element.dataset.tone=runStatusTone(text);if(element.title!==title)element.title=title;
}

/** The run control's Pause/Resume: always present so the control keeps its width, enabled only while something runs. */
export function setPauseButton(button,{paused=false,enabled=false}={}){if(!button.querySelector('svg'))setRunButtonLabel(button,'Pause');const label=paused?'Resume':'Pause';button.setAttribute('aria-label',label);button.dataset.tooltip=label;button.classList.add('ds-run-pause');button.disabled=!enabled;button.setAttribute('aria-pressed',String(!!paused));}

/** Start/Stop style buttons: a play or stop icon before the label; textContent stays the label. */
export function setRunButtonLabel(button,label){const icon=/^stop/i.test(label)?'stop':/^pause/i.test(label)?'pause':/^(start|take over|resume)/i.test(label)?'play':'reset';const text=String(label).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));button.innerHTML=`${iconSvg(icon)}<span class="ds-visually-hidden">${text}</span>`;button.classList.add('ds-run-button');button.setAttribute('aria-label',String(label));button.dataset.tooltip=String(label);}
