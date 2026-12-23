// The design tokens as the stylesheet declares them: name, what each maps to per theme, and the value in use now.
const root = document.documentElement;
const TIERS = {
  colour: ['Colour palettes and alphas', /^--xrb-(palette-|alpha-|white$|black$|gradient-)/],
  scales: ['Space, type, radius, opacity, motion, layers and elevation', /^--xrb-(space-\d|font-|line-height-|radius-|opacity-|duration-|ease-|z-|shadow-(thumb|popover|overlay|drawer|inset|pressed|hairline)$)/],
  semantic: ['Semantic tokens', /^--xrb-(surface-|text-|border-|interactive|focus-|selection-|success|warning|error|info|rebuild|test|chart-|switch-|label-|disabled-|space-(field|stack|section)|shadow-(selected|ring|thumb-hover|focus-offset|chosen|halo-|drop-))/],
  aliases: ['Aliases for scripts and plugins', /^--(bg|surface|surface-2|log-bg|fg|muted|on-accent|line|field-hover-line|accent|accent-soft|scrim|switch-thumb|ok|ok-soft|warn|warn-soft|err|err-soft|update|update-soft|rebuild|rebuild-soft|test|test-soft|chart-violet|c-[a-z0-9-]+|font-sans|font-mono)$/],
};
const STATES = { colour: ['colour'], scales: ['scales'], semantic: ['semantic', 'aliases'], component: ['component'] };

const declared = new Map();
function collect(list) {
  for (const rule of list) {
    if (!(rule instanceof CSSStyleRule)) {
      if (rule.cssRules && !/prefers-color-scheme/.test(rule.conditionText ?? '')) collect(rule.cssRules);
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
}
for (const sheet of document.styleSheets) {
  try { collect(sheet.cssRules); } catch { /* cross-origin font sheet */ }
}

const tierOf = name => Object.entries(TIERS).find(([, [, pattern]]) => pattern.test(name))?.[0] ?? 'component';
const resolve = name => getComputedStyle(root).getPropertyValue(name).trim();
const looksColour = value => /^(#|rgb|hsl|color-mix|linear-gradient)/.test(value);
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function sample(name, value) {
  const box = el('span', 'design-token-sample');
  const plain = !looksColour(value) && !/-(space-\d|radius-|shadow-|font-size-|font-weight-|opacity-)/.test(name);
  if (plain) return null;
  if (looksColour(value)) box.style.background = `var(${name})`;
  else if (/-space-\d/.test(name)) { box.style.inlineSize = `var(${name})`; box.classList.add('is-space'); }
  else if (/-radius-/.test(name)) { box.style.borderRadius = `var(${name})`; box.classList.add('is-shape'); }
  else if (/-shadow-/.test(name)) { box.style.boxShadow = `var(${name})`; box.classList.add('is-shape'); }
  else if (/-font-size-/.test(name)) { box.textContent = 'Aa'; box.style.fontSize = `var(${name})`; box.classList.add('is-type'); }
  else if (/-font-weight-/.test(name)) { box.textContent = 'Aa'; box.style.fontWeight = `var(${name})`; box.classList.add('is-type'); }
  else if (/-opacity-/.test(name)) { box.style.opacity = `var(${name})`; box.classList.add('is-shape'); }
  return box;
}
function table(title, names) {
  const section = el('section', 'card xrb-stack');
  section.append(el('h2', 'xrb-section-label', `${title} (${names.length})`));
  const grid = el('div', 'design-token-grid');
  for (const label of ['Token', 'Light', 'Dark', 'In use']) grid.append(el('span', 'design-token-head', label));
  for (const name of names) {
    const entry = declared.get(name) ?? {};
    const value = resolve(name);
    const cell = el('span', 'design-token-value');
    cell.append(...[sample(name, value), el('code', 'design-token-map', value)].filter(Boolean));
    grid.append(el('code', 'design-token-name', name), el('code', 'design-token-map', entry.light ?? ''), el('code', 'design-token-map', entry.dark ?? 'same'), cell);
  }
  section.append(grid);
  return section;
}

const state = new URLSearchParams(location.search).get('state') ?? 'colour';
function draw() {
  const view = document.querySelector('#token-case');
  const names = [...declared.keys()].sort();
  view.replaceChildren(...STATES[state].map(tier => table(
    tier === 'component' ? 'Component and layout tokens' : TIERS[tier][0],
    names.filter(name => tierOf(name) === tier))));
}
try {
  if (!STATES[state]) throw new Error('Unknown preview state.');
  draw();
  // The values in use depend on the theme, so redraw when it changes.
  new MutationObserver(draw).observe(root, {attributes: true, attributeFilter: ['data-theme']});
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector('#case-error');
  note.textContent = error.message;
  note.hidden = false;
}
