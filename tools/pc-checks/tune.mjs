// The tune check's reading of what `bench:hands turn`, `fresh` and `sweep --latency-variants` print: one verdict line per
// tracker setting, kept apart from engine.mjs because it only reads tables and result files (docs/pc-checks.md).

export const ENGINE_NAMES = { tensorrt: 'TensorRT', cuda: 'CUDA' };
/** Each result file bench:hands listed that did not open again: the replay made it and lost it, so the run fails, not reads incomplete. */
export const replayFaults = runs => runs.filter(r => !r.result).map(r => `Result ${r.resultFile} did not open again.`);

/** A markdown table as its header cells and its body rows, each a list of cells; separator rows are dropped. */
export function parseTable(lines) {
  const rows = lines.filter(line => line.trim().startsWith('|')).map(line => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim()));
  const [header = [], ...body] = rows;
  return { header, rows: body.filter(cells => !cells.every(cell => /^:?-+:?$/.test(cell))) };
}

const asRecords = ({ header, rows }) => rows.map(cells => Object.fromEntries(header.map((heading, i) => [heading, cells[i] ?? ''])));
const column = (record, start) => Object.entries(record).find(([heading]) => heading.startsWith(start))?.[1] ?? 'n/a';

/**
 * Whether the hand models ran on TensorRT, from the notes of every TensorRT run's result file: `runs` are
 * `{ engine, notes }` of the runs that finished. A run bench:hands saw fall back to CUDA says so in its notes.
 */
export function tensorrtState(runs) {
  const tensorrt = runs.filter(r => r.engine === 'tensorrt');
  if (!tensorrt.length) return { ran: null, text: 'not known: no TensorRT run finished' };
  const fallback = tensorrt.flatMap(r => r.notes ?? []).find(note => /^TensorRT was requested/.test(note));
  if (fallback) return { ran: false, text: `no: ${fallback}` };
  if (tensorrt.every(r => (r.notes ?? []).some(note => /hand models ran on TensorRT/.test(note)))) return { ran: true, text: `yes, in all ${tensorrt.length} TensorRT runs` };
  return { ran: null, text: 'not known: some TensorRT runs name no engine in their notes' };
}

/**
 * Why a replay's TensorRT runs are no reading of TensorRT, as short sentences: a run bench:hands saw fall back to CUDA measured
 * CUDA under TensorRT's name. `runs` are the replay's runs, each with its engine and its result file.
 */
export const tensorrtGaps = runs => tensorrtState(runs.map(r => ({ engine: r.engine, notes: r.result?.notes ?? [] }))).ran === false ? ['TensorRT fell back to CUDA.'] : [];

/** The engines to read a verdict from, best first: TensorRT is what ships once it runs, so it decides when it did. */
const engineOrder = ran => (ran === true ? ['TensorRT', 'CUDA'] : ['CUDA', 'TensorRT']);

/**
 * The verdict of an off/on comparison table (turn or fresh): the primary engine's own verdict column decides. Resolves
 * to `{ decision, text }`; `column` names the verdict column, `change` the words after "change".
 */
function comparisonVerdict({ setting, table, verdictColumn, change, keep, order, unavailable }) {
  if (unavailable) return `${setting}: not compared: ${unavailable}`;
  const rows = asRecords(parseTable(table)).map(r => ({ name: ENGINE_NAMES[r.Engine] ?? r.Engine, record: r }));
  const primary = order.map(name => rows.find(r => r.name === name)).find(Boolean);
  if (!primary || primary.record[verdictColumn] === undefined) return `${setting}: not decided: the table has no ${verdictColumn} column or no engine row to read.`;
  const helps = /^yes\b/.test(primary.record[verdictColumn]);
  const numbers = r => Object.entries(r.record).filter(([heading]) => heading !== 'Engine' && heading !== verdictColumn).map(([heading, value]) => `${heading} ${value}`).join('; ');
  const per = [primary, ...rows.filter(r => r !== primary)].map(r => `${r.name} (${r.record[verdictColumn]}): ${numbers(r)}`).join(' | ');
  return `${setting}: ${helps ? `change (${change})` : `keep (${keep})`}. Decided on ${primary.name}. ${per}`;
}

/** Rows of one sweep table, with the columns this reading uses found by their heading. */
export function sweepRows(table) {
  return asRecords(parseTable(table)).map(r => ({
    rate: column(r, 'Tracking fps (set)'), name: column(r, 'Configuration'), drops: column(r, 'Hand drops'), gap: column(r, 'Gap a drop leaves'),
    lag: column(r, 'Lag ms'), jitter: column(r, 'Jitter at rest'), ship: column(r, 'Ship'),
  }));
}

const dropsOf = row => `drops ${row.drops}, gap ${row.gap} ms, lag ${row.lag} ms, jitter ${row.jitter} mm`;

/** One setting's verdict from the sweeps: change when, at every measured rate on the deciding engine, one of its variants ships. */
function sweepVerdict({ setting, variants, change, keep, sweeps, order }) {
  const available = order.filter(name => sweeps[name]?.rows?.length);
  if (!available.length) {
    const reasons = [...new Set(order.map(name => sweeps[name]?.unavailable).filter(Boolean))];
    return `${setting}: not compared: ${reasons.length ? reasons.join('; ') : 'no sweep finished'}`;
  }
  const readings = name => {
    const rows = sweeps[name].rows;
    return [...new Set(rows.map(r => r.rate))].map(rate => {
      const base = rows.find(r => r.rate === rate && r.name === 'baseline');
      const mine = variants.map(v => rows.find(r => r.rate === rate && r.name === v)).filter(Boolean);
      return { rate, base, mine, ships: mine.filter(r => /^yes\b/.test(r.ship)) };
    });
  };
  const text = name => readings(name).map(({ rate, base, mine }) => `${rate} fps: shipped ${base ? dropsOf(base) : 'not measured'}; ${mine.map(r => `${r.name} ${dropsOf(r)}, ship ${r.ship}`).join('; ') || 'variant not measured'}`).join(' / ');
  const primary = available[0];
  const decided = readings(primary);
  const change_ = decided.length > 0 && decided.every(r => r.ships.length > 0);
  const others = available.slice(1).map(name => `${name}: ${text(name)}`);
  return `${setting}: ${change_ ? `change (${change}; ${[...new Set(decided.flatMap(r => r.ships.map(s => s.name)))].join(', ')} ships)` : `keep (${keep})`}. Decided on ${primary}. ${primary}: ${text(primary)}${others.length ? ` | ${others.join(' | ')}` : ''}`;
}

/**
 * The verdict lines of the tune check, one per setting, ending with the TensorRT line. `turn` and `fresh` are
 * `{ table }` or `{ unavailable }`; `sweeps` maps an engine name to `{ rows }` or `{ unavailable }`; `runs` are every finished
 * run's `{ engine, notes }`. `drops` is a sentence on the shipped settings' hand drops for the two comparisons that do not count them.
 */
export function tuneVerdicts({ turn, fresh, sweeps, runs }) {
  const state = tensorrtState(runs);
  const order = engineOrder(state.ran);
  const baseline = order.map(name => sweeps[name]?.rows?.filter(r => r.name === 'baseline')).find(rows => rows?.length);
  const drops = baseline
    ? `Hand drops are not counted in this replay; in the sweep the shipped settings drop the hand ${baseline.map(r => `${r.drops} times at ${r.rate} fps`).join(', ')} (in brackets: drops after a pass of 50 ms or more).`
    : 'Hand drops are not counted in this replay, and no sweep finished to count them.';
  const withDrops = (line, comparison) => (comparison.unavailable ? line : `${line} ${drops}`);
  const sweep = (setting, variants, change, keep) => sweepVerdict({ setting, variants, change, keep, sweeps, order });
  return [
    withDrops(comparisonVerdict({ setting: 'turnWait', table: turn.table, unavailable: turn.unavailable, verdictColumn: 'Wait helps', change: 'turn it on', keep: 'leave it off', order }), turn),
    withDrops(comparisonVerdict({ setting: 'freshFrames', table: fresh.table, unavailable: fresh.unavailable, verdictColumn: 'Setting helps', change: 'turn it on', keep: 'leave it off', order }), fresh),
    sweep('second-hand search interval', ['search-every-10'], 'look for a second hand every 10th pass instead of every 3rd', 'every 3rd pass'),
    sweep('depth sample', ['depth-box-0.5'], 'depth box scale 0.5 instead of 0.25', 'depth box scale 0.25'),
    sweep('smoothing', ['filter-1.5-40-3', 'filter-pass-through'], 'lighter One Euro filter instead of 1.0 / 5.0 / 1.0', 'One Euro 1.0 / 5.0 / 1.0'),
    `Hand models ran on TensorRT: ${state.text}`,
  ];
}
