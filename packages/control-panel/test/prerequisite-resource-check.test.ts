import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPrerequisiteResources, refuseSetupInputs, refuseUnsafeSetupResource } from '../src/prerequisite-resources.ts';

// Intent (XR2-1210 option A): the setup files are admitted by what they hold, never by a byte pin, so each property the
// pins were reviewed for has its own refusal.
const SETUP_BUNDLE = 'const e=document.createElement("dialog");e.className="ds-dialog";e.textContent="Install prerequisites";';
const SETUP_STYLE = '.ds-dialog{background:var(--bg);color:var(--text)}.ds-icon{mask:url("data:image/svg+xml;utf8,<svg/>")}';

test('the shipped setup files pass the property check and hold no build-tool name', async () => {
  const { files } = await buildPrerequisiteResources();
  assert.deepEqual(Object.keys(files), ['setup.mjs', 'design-system.css', 'style.css', 'hands.css', 'host.css', 'index.html']);
  refuseUnsafeSetupResource('setup.mjs', SETUP_BUNDLE); refuseUnsafeSetupResource('style.css', SETUP_STYLE);
});

for (const [property, name, text, pattern] of [
  ['a joined build-tool name', 'style.css', `${SETUP_STYLE}.xrb-dialog{display:grid}`, /names the build tool/],
  ['a short build-tool name in a key', 'setup.mjs', `${SETUP_BUNDLE}const o={xrb:1};`, /names the build tool/],
  ['a short build-tool name as a member', 'setup.mjs', `${SETUP_BUNDLE}window.xrb=1;`, /names the build tool/],
  ['an http address', 'setup.mjs', `${SETUP_BUNDLE}e.dataset.help="https://example.org/models";`, /outside address/],
  ['a protocol-relative address', 'hands.css', `${SETUP_STYLE}.ds-hero::after{content:"//cdn.example.org/hero"}`, /outside address/],
  ['a stylesheet url()', 'design-system.css', `${SETUP_STYLE}.ds-hero{background:url(hero.png)}`, /fetches/],
  ['an @import', 'style.css', `@import "other.css";${SETUP_STYLE}`, /fetches/],
  ['a fetch call', 'setup.mjs', `${SETUP_BUNDLE}fetch("/models");`, /loads code or makes a network call/],
  ['a dynamic import', 'setup.mjs', `${SETUP_BUNDLE}import("./more.js");`, /loads code or makes a network call/],
  ['an import statement', 'setup.mjs', `import{a}from"./a.js";${SETUP_BUNDLE}`, /loads code or makes a network call/],
  ['a WebSocket', 'setup.mjs', `${SETUP_BUNDLE}new WebSocket("host");`, /loads code or makes a network call/],
  ['a sendBeacon call', 'setup.mjs', `${SETUP_BUNDLE}navigator.sendBeacon("/log","x");`, /loads code or makes a network call/],
  ['the panel transport', 'setup.mjs', `${SETUP_BUNDLE}const u="/api/jobs";`, /panel transport/],
] as const) test(`a setup file with ${property} is refused`, () => assert.throws(() => refuseUnsafeSetupResource(name, text), pattern));

test('a bundle input outside the setup folders is refused, and its own folders pass', () => {
  refuseSetupInputs(['design-system/enhancers/tabs.js', 'shared/models/setup-help.ts', 'features/hands/mesh-setup-view.js', 'features/console/packaged-setup.js']);
  assert.throws(() => refuseSetupInputs(['features/console/packaged-setup.js', 'features/settings/token-store.js']), /outside the setup's own folders/);
  assert.throws(() => refuseSetupInputs(['../../secrets.js']), /outside the setup's own folders/);
});
