import { join } from './types.ts';

/** A plugin's or filter's emoji symbol, tinted to the theme; `detailed` keeps an emoji's inner detail instead of flattening it. */
export function Glyph({ symbol, detailed = false }: { symbol: string; detailed?: boolean }) {
  return <span className="plugin-symbol" aria-hidden="true"><span className={join('plugin-symbol-emoji plugin-symbol-tinted', detailed && 'xrb-glyph-detail')}>{symbol}</span></span>;
}
