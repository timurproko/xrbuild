import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import type { VoiceAssistant } from '../assistant.ts';
import { describe } from '../validator.ts';
import type { VoiceEvent } from '../types.ts';
import type { ModelStatusSource } from '../model/client.ts';
import { PHRASES, UNSEEN_PHRASES, COMMAND_KINDS, LANGUAGES } from '../test-app/phrases.ts';
import { percent, runReplay, summarize, type PhraseResult } from '../test-app/replay.ts';

/** The bar the first release is held to: correct sentences per language. */
export const BAR = { en: 90, other: 80 } as const;

const panel: CSSProperties = { position: 'fixed', top: 0, right: 0, bottom: 0, width: 440, overflow: 'auto', background: 'rgba(16,18,22,0.96)', color: '#dfe5ee', font: '12px/1.45 ui-monospace, Consolas, monospace', padding: 12, boxSizing: 'border-box', zIndex: 10 };
const field: CSSProperties = { width: '100%', boxSizing: 'border-box', background: '#0d0f12', color: 'inherit', border: '1px solid #3a4150', padding: '6px 8px', font: 'inherit' };
const small: CSSProperties = { background: '#262c38', color: 'inherit', border: '1px solid #3a4150', padding: '3px 8px', font: 'inherit', cursor: 'pointer' };

interface Entry { at: number; event: VoiceEvent }

/**
 * The developer view: type a command, see the context, the model's words, the calls, the check and what ran, and replay the
 * 120 phrases of the test app against the model to get accuracy per language and kind of command. Off unless the app turns
 * the setting on; an app that does not declare Voice Assistant never loads it.
 */
export function DeveloperView({ assistant, model: source, onClose }: { assistant: VoiceAssistant; model?: ModelStatusSource; onClose?: () => void }) {
  const [log, setLog] = useState<Entry[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [declared, setDeclared] = useState(0);
  const [replay, setReplay] = useState<{ results: PhraseResult[]; running: boolean; done: number; total: number } | null>(null);
  const [rules, setRules] = useState(true);
  const abort = useRef<AbortController | null>(null);
  // Drawn again at each change of the model's status, so loading gives way to ready or failed as it happens.
  const subscribe = useCallback((listener: () => void) => source ? source.subscribe(listener) : () => {}, [source]);
  const model = useSyncExternalStore(subscribe, () => source?.status);
  useEffect(() => assistant.subscribe(event => setLog(entries => [...entries.slice(-199), { at: performance.now(), event }])), [assistant]);
  useEffect(() => assistant.registry.subscribe(() => setDeclared(n => n + 1)), [assistant]);
  void declared;

  const send = async (sentence: string) => {
    if (!sentence.trim() || busy) return;
    setBusy(true); setText('');
    try { await assistant.handle(sentence, 'typed'); } finally { setBusy(false); }
  };
  const runSet = async (phrases: readonly (typeof PHRASES)[number][]) => {
    abort.current = new AbortController();
    setReplay({ results: [], running: true, done: 0, total: phrases.length });
    // The replay uses the model the app runs, on the test app held in memory, so the live screen is never touched.
    const results = await runReplay(assistant.commands, phrases, { signal: abort.current.signal, fixedPhrases: rules,
      onResult: (_result, done) => setReplay(current => current && { ...current, done }) });
    setReplay({ results, running: false, done: results.length, total: phrases.length });
    // For the console and for a test that reads every phrase's result, not only the totals.
    (window as unknown as { voiceReplay?: PhraseResult[] }).voiceReplay = results;
  };
  const summary = replay && !replay.running ? summarize(replay.results) : null;
  const awaiting = assistant.awaiting;
  const controls = assistant.registry.allControls();
  const actions = assistant.registry.allActions();

  return <div style={panel} data-voice="developer-view">
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
      <strong>Voice Assistant · developer view</strong>
      {onClose ? <button style={small} onClick={onClose}>Close</button> : null}
    </div>
    <div data-voice="model-status">Commands model: {model ? `${model.state}${model.state === 'loading' && model.total ? ` ${Math.round(100 * (model.loaded ?? 0) / model.total)}%` : ''}${model.device ? ` on ${model.device}` : ''}${model.loadMs ? ` · loaded in ${Math.round(model.loadMs)} ms` : ''}${model.message ? ` · ${model.message}` : ''}` : 'not started'}</div>
    <form onSubmit={event => { event.preventDefault(); void send(text); }} style={{ margin: '8px 0' }}>
      <input data-voice="input" style={field} value={text} onChange={event => setText(event.target.value)} placeholder="Type a command" disabled={busy} autoComplete="off" />
    </form>
    {awaiting === 'clarify' ? <div data-voice="awaiting">Waiting for which one. Type a name or number.</div> : null}
    {awaiting === 'proposal' ? <div data-voice="awaiting">Waiting for a yes or no. <button style={small} onClick={() => void send('yes')}>Yes</button> <button style={small} onClick={() => void send('no')}>No</button></div> : null}
    <div data-voice="log" style={{ margin: '8px 0' }}>
      {log.map((entry, index) => <LogLine key={index} entry={entry} />)}
    </div>
    <details>
      <summary>Declared now: {controls.length} controls, {actions.length} actions</summary>
      <div data-voice="declared">
        {controls.map(control => <div key={control.id}>{control.id} ({control.kind}) {JSON.stringify(control.read().value ?? null)}</div>)}
        {actions.map(action => <div key={action.id}>action {action.id}</div>)}
      </div>
    </details>
    <div style={{ marginTop: 10 }}>
      <button style={small} data-voice="replay" disabled={replay?.running} onClick={() => void runSet(PHRASES)}>Replay {PHRASES.length} phrases</button>{' '}
      <button style={small} data-voice="replay-unseen" disabled={replay?.running} onClick={() => void runSet(UNSEEN_PHRASES)}>Replay {UNSEEN_PHRASES.length} unseen phrases</button>{' '}
      <label style={{ marginRight: 8 }}><input type="checkbox" data-voice="replay-rules" checked={rules} disabled={replay?.running} onChange={event => setRules(event.target.checked)} /> Fixed phrases first</label>
      {replay?.running ? <button style={small} onClick={() => abort.current?.abort()}>Stop</button> : null}{' '}
      {replay ? <span data-voice="replay-progress">{replay.done} / {replay.total}</span> : null}
    </div>
    {summary ? <Table summary={summary} /> : null}
  </div>;
}

/** Context as the panel's one small opener. This overlay loads no panel stylesheet, so the opener's size, colour and chevron (design-system.css, .ds-disclosure) are drawn inline. */
function ContextEntry({ count, text }: { count: number; text: string }) {
  const [open, setOpen] = useState(false);
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary style={{ display: 'flex', alignItems: 'baseline', gap: 6, listStyle: 'none', cursor: 'pointer', color: '#97a2b3', fontSize: '.78rem', fontWeight: 500 }}>
      <span aria-hidden style={{ flex: 'none', alignSelf: 'center', width: 5, height: 5, boxSizing: 'border-box', border: 'solid currentColor', borderWidth: '0 2px 2px 0', transform: `rotate(${open ? 45 : -45}deg)`, transition: 'transform .12s' }} />
      Context ({count} controls)
    </summary>
    <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{text}</pre>
  </details>;
}

function LogLine({ entry }: { entry: Entry }) {
  const { event } = entry;
  switch (event.type) {
    case 'heard': return <div style={{ color: '#8fb4ff' }}>› {event.text}</div>;
    case 'context': return <ContextEntry count={event.context.controls.length} text={event.text} />;
    case 'model': return <div>model {Math.round(event.ms)} ms: <code>{event.output}</code></div>;
    case 'matched': return <div>fixed phrase: {event.calls.map(call => `${call.name}(${Object.entries(call.args).map(([k, v]) => `${k}=${v}`).join(', ')})`).join('; ')}</div>;
    case 'calls': return <div>calls: {event.calls.map(call => `${call.name}(${Object.entries(call.args).map(([k, v]) => `${k}=${v}`).join(', ')})`).join('; ') || 'none'}</div>;
    case 'checked': return <div>check: {event.result.actions.length} accepted · {event.result.refused.length} refused · {event.result.ambiguous.length} unsure{event.result.refused.map((r, i) => <div key={i} style={{ color: '#e6b36a' }}>  refused: {r.reason}</div>)}{event.result.actions.map((a, i) => <div key={i}>  accepted: {describe(a)}</div>)}</div>;
    case 'ran': return <div style={{ color: '#7bd88f' }}>ran: {event.descriptions.join('; ')}</div>;
    case 'clarify': return <div style={{ color: '#e6b36a' }}>{event.question} {event.candidates.map(c => c.label).join(' / ')}</div>;
    case 'proposal': return <div style={{ color: '#e6b36a' }}>would: {event.descriptions.join('; ')}</div>;
    case 'declined': return <div style={{ color: '#e6b36a' }}>declined: {event.reason}</div>;
    case 'undone': return <div style={{ color: '#7bd88f' }}>undone: {event.description}</div>;
    case 'error': return <div style={{ color: '#ff8a8a' }}>error: {event.message}</div>;
  }
}

function Table({ summary }: { summary: ReturnType<typeof summarize> }) {
  const cell: CSSProperties = { padding: '2px 6px', textAlign: 'right', borderBottom: '1px solid #2a303c' };
  const bar = (language: string) => language === 'en' ? BAR.en : BAR.other;
  return <table data-voice="table" style={{ borderCollapse: 'collapse', marginTop: 8 }}>
    <thead><tr><th style={cell}></th>{LANGUAGES.map(l => <th key={l} style={cell}>{l}</th>)}<th style={cell}>all</th></tr></thead>
    <tbody>
      {COMMAND_KINDS.map(kind => <tr key={kind}><td style={{ ...cell, textAlign: 'left' }}>{kind}</td>
        {LANGUAGES.map(l => <td key={l} style={cell}>{percent(summary.byLanguageAndKind[l][kind])}%</td>)}
        <td style={cell}>{percent(summary.byKind[kind])}%</td></tr>)}
      <tr data-voice="totals"><td style={{ ...cell, textAlign: 'left' }}>all kinds</td>
        {LANGUAGES.map(l => <td key={l} style={{ ...cell, color: percent(summary.byLanguage[l]) >= bar(l) ? '#7bd88f' : '#ff8a8a' }}>{percent(summary.byLanguage[l])}%</td>)}<td style={cell}></td></tr>
      <tr><td style={{ ...cell, textAlign: 'left' }} colSpan={7}>{summary.byRules} of {Object.values(summary.byLanguage).reduce((n, t) => n + t.total, 0)} sentences understood by fixed phrases · model time per sentence: mean {Math.round(summary.latency.meanMs)} ms · p95 {Math.round(summary.latency.p95Ms)} ms · max {Math.round(summary.latency.maxMs)} ms</td></tr>
    </tbody>
  </table>;
}
