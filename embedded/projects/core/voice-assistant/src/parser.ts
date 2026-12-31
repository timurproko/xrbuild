import type { RawCall } from './types.ts';

const ESCAPE = '<escape>';

/** Reads one `{key:value,...}` body. A value is `<escape>text<escape>`, a number, `true`/`false`, or a nested value kept as text. */
function parseArguments(body: string): RawCall['args'] {
  const args: RawCall['args'] = {};
  let i = 0;
  while (i < body.length) {
    while (i < body.length && (body[i] === ',' || body[i] === ' ' || body[i] === '\n')) i++;
    const colon = body.indexOf(':', i);
    if (colon < 0) break;
    const key = body.slice(i, colon).trim().replace(/^<escape>|<escape>$/g, '');
    i = colon + 1;
    let value: string | number | boolean;
    if (body.startsWith(ESCAPE, i)) {
      const end = body.indexOf(ESCAPE, i + ESCAPE.length);
      const close = end < 0 ? body.length : end;
      value = body.slice(i + ESCAPE.length, close);
      i = end < 0 ? body.length : end + ESCAPE.length;
    } else {
      let end = body.indexOf(',', i);
      if (end < 0) end = body.length;
      const raw = body.slice(i, end).trim();
      i = end;
      value = raw === 'true' ? true : raw === 'false' ? false : raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;
    }
    if (/^[a-zA-Z_][\w]*$/.test(key)) args[key] = value;
  }
  return args;
}

/**
 * The calls in the text FunctionGemma wrote: `<start_function_call>call:name{key:<escape>value<escape>}<end_function_call>`,
 * one after another. The markers may be missing (a decoder that drops special tokens), so a call is found by `call:name{`
 * and ends at the brace that closes it outside any `<escape>` text. Anything else the model said is not a call.
 */
export function parseCalls(output: string): RawCall[] {
  const calls: RawCall[] = [];
  const start = /call:([a-zA-Z_][\w]*)\{/g;
  let match: RegExpExecArray | null;
  while ((match = start.exec(output))) {
    let depth = 1, i = match.index + match[0].length, inside = false;
    const from = i;
    for (; i < output.length && depth > 0; i++) {
      if (output.startsWith(ESCAPE, i)) { inside = !inside; i += ESCAPE.length - 1; continue; }
      if (inside) continue;
      if (output[i] === '{') depth++;
      else if (output[i] === '}') depth--;
    }
    const body = output.slice(from, depth === 0 ? i - 1 : i);
    calls.push({ name: match[1], args: parseArguments(body) });
    start.lastIndex = i;
  }
  return calls;
}
