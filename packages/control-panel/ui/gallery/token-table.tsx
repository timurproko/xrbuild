// The design tokens as the stylesheet declares them: name, what each maps to per theme, and the value in use now.
import { useEffect, useMemo, useState } from 'react';

type Declared = { light?: string; dark?: string };

/** Every custom property a :root rule declares, per theme, read from the loaded stylesheets. */
function declaredTokens(): Map<string, Declared> {
  const declared = new Map<string, Declared>();
  const collect = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (!(rule instanceof CSSStyleRule)) {
        const grouping = rule as CSSGroupingRule & { conditionText?: string };
        if (grouping.cssRules && !/prefers-color-scheme/.test(grouping.conditionText ?? '')) collect(grouping.cssRules);
        continue;
      }
      if (!/:(root|host)\b/.test(rule.selectorText) || /:not\(\[data-theme="light"\]\)/.test(rule.selectorText)) continue;
      const dark = /data-theme="dark"/.test(rule.selectorText);
      for (const name of rule.style) {
        if (!name.startsWith('--')) continue;
        const entry = declared.get(name) ?? {};
        entry[dark ? 'dark' : 'light'] = rule.style.getPropertyValue(name).trim();
        declared.set(name, entry);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try { collect(sheet.cssRules); } catch { /* The cross-origin font sheet cannot be read. */ }
  }
  return declared;
}

/** The tiers the stylesheet is organised in; a token no pattern names is a component or layout token. */
const TIERS = {
  palette: /^--xrb-(palette-|alpha-|white$|black$|gradient-)/,
  scales: /^--xrb-(space-\d|font-|line-height-|radius-|opacity-|duration-|ease-|z-|shadow-(thumb|popover|overlay|drawer|inset|pressed|hairline)$)/,
  semantic: /^--xrb-(surface-|text-|border-|interactive|focus-|selection-|success|warning|error|info|rebuild|test|chart-|switch-|label-|disabled-|space-(field|stack|section)|shadow-(selected|ring|thumb-hover|focus-offset|chosen|halo-|drop-))/,
  aliases: /^--(bg|surface|surface-2|log-bg|fg|muted|on-accent|line|field-hover-line|accent|accent-soft|scrim|switch-thumb|ok|ok-soft|warn|warn-soft|err|err-soft|update|update-soft|rebuild|rebuild-soft|test|test-soft|chart-violet|c-[a-z0-9-]+|font-sans|font-mono)$/,
};
export const tier = {
  primitive: (name: string) => TIERS.palette.test(name) || TIERS.scales.test(name),
  semantic: (name: string) => TIERS.semantic.test(name) && !TIERS.palette.test(name) && !TIERS.scales.test(name),
  aliases: (name: string) => TIERS.aliases.test(name),
  component: (name: string) => !Object.values(TIERS).some(pattern => pattern.test(name)),
};
export const TOKEN_PATTERNS = TIERS;

const resolve = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const looksColor = (value: string) => /^(#|rgb|hsl|color-mix|linear-gradient)/.test(value);

/** A small picture of what the token's value draws, or nothing for a value with no look. */
function Sample({ name, value }: { name: string; value: string }) {
  const style = `var(${name})`;
  if (looksColor(value)) return <span className="design-token-sample" style={{ background: style }} />;
  if (/-space-\d/.test(name)) return <span className="design-token-sample is-space" style={{ inlineSize: style }} />;
  if (/-radius-/.test(name)) return <span className="design-token-sample is-shape" style={{ borderRadius: style }} />;
  if (/-shadow-/.test(name)) return <span className="design-token-sample is-shape" style={{ boxShadow: style }} />;
  if (/-font-size-/.test(name)) return <span className="design-token-sample is-type" style={{ fontSize: style }}>Aa</span>;
  if (/-font-weight-/.test(name)) return <span className="design-token-sample is-type" style={{ fontWeight: style }}>Aa</span>;
  if (/-opacity-/.test(name)) return <span className="design-token-sample is-shape" style={{ opacity: style }} />;
  return null;
}

/** The tokens whose name matches, as a table of name, light value, dark value and value in use. Redraws when the theme changes. */
export function TokenTable({ match }: { match: RegExp | ((name: string) => boolean) }) {
  const declared = useMemo(declaredTokens, []);
  const [, redraw] = useState(0);
  useEffect(() => {
    const again = () => redraw(count => count + 1);
    const observer = new MutationObserver(again);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const media = matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', again);
    return () => { observer.disconnect(); media.removeEventListener('change', again); };
  }, []);
  const test = typeof match === 'function' ? match : (name: string) => match.test(name);
  const names = [...declared.keys()].filter(test).sort();
  return (
    <div className="design-token-grid">
      {['Token', 'Light', 'Dark', 'In use'].map(label => <span key={label} className="design-token-head">{label}</span>)}
      {names.map(name => {
        const entry = declared.get(name)!, value = resolve(name);
        return (
          <div key={name} className="design-token-row">
            <code className="design-token-name">{name}</code>
            <code className="design-token-map">{entry.light ?? ''}</code>
            <code className="design-token-map">{entry.dark ?? 'same'}</code>
            <span className="design-token-value"><Sample name={name} value={value} /><code className="design-token-map">{value}</code></span>
          </div>
        );
      })}
    </div>
  );
}
