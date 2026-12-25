import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';

test('sidebar stacks fit their container and hand layer headers wrap badges below the title in a narrow sidebar',async()=>{
  const ui=path.resolve(import.meta.dirname,'../ui');
  const [system,hands]=await Promise.all(['design-system/design-system.css','features/hands/hands.css'].map(file=>fs.readFile(path.join(ui,file),'utf8')));
  assert.match(system,/\.xrb-stack, \.xrb-sidebar-section \{ display: grid; grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(hands,/\.hands-mesh-layer \{ container-type: inline-size; \}/);
  assert.match(hands,/@container \(max-width: 360px\) \{[\s\S]*?\.hands-mesh-layer-header::after \{ content: ""; order: 3; flex: 0 0 100%; height: 0; \}[\s\S]*?\[data-mesh-install\], \[data-mesh-ready\], \[data-mesh-delivery-retry\], \[data-correction-install\], \[data-correction-ready\], \[data-correction-delivery-retry\]\) \{ order: 4;/, 'mesh and corrective layer cards wrap their badges the same way');
});

test('workspace sidebar scrollbars sit in the side padding and unready mesh layers are disabled in Display',async()=>{
  const ui=path.resolve(import.meta.dirname,'../ui');
  const [system,hands,handsCss,post]=await Promise.all(['design-system/design-system.css','pages/hands.js','features/hands/hands.css','features/hands/hands-postprocessing.js'].map(file=>fs.readFile(path.join(ui,file),'utf8')));
  assert.match(system,/\.xrb-workspace-sidebar-content \{[^}]*margin-inline: calc\(-1 \* var\(--card-inline\)\); padding-inline: var\(--card-inline\); \}/);
  assert.match(post,/onLayer\(p && \([^)]*\) \? \{ label: p\.label, ready: !prerequisite \} : null\)/);
  const display=await fs.readFile(path.join(ui,'features/hands/display.tsx'),'utf8');
  assert.match(display,/const isOn = [^\n]*choice\.ready && model\.value\.includes\(choice\.key\)/);
  assert.match(display,/checked=\{isOn\(model, choice\)\} disabled=\{!choice\.ready\}/);
  assert.match(handsCss,/\.hands-display-check:has\(input:disabled\) \{ cursor: default; \}/);
  assert.match(handsCss,/\.hands-display-check input\[type="checkbox"\]:disabled \{ opacity: 1;/, 'an unready layer keeps its label readable and its checkbox visible');
});
