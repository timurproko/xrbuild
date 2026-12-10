import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {test} from 'node:test';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {componentApp}=await import(pathToFileURL(createRequire(path.join(process.env.XRB_CORE,'packages/plugin-api/index.ts')).resolve('@xr-build/react/testing')));
test('Launcher imports public UI Kit app components, never its bootstrap or private controls',async()=>{
 const source=await readFile(path.join(root,'src/scene.tsx'),'utf8');
 const names=source.match(/import\s*\{([^}]+)\}\s*from '@app\/ui-components'/)[1].split(',').map(s=>s.trim()).sort();assert.deepEqual(names,['Board','Button','Dialog','Label','UiKitThemeProvider','type UiKitThemeSelection']);
 assert.doesNotMatch(source,/new (Button|Dialog|Label)|ui-kit\/src|ui-kit-app\/|main\.tsx/);
 let fetches=0;const imported=await componentApp(root,{entry:'index.ts',fetch:()=>{fetches++;throw Error('import must not fetch');}});
 assert.equal(typeof imported.exports.LauncherScene,'function');assert.equal(typeof imported.exports.LauncherCard,'function');assert.equal(imported.exports.uiKitTheme.defaultTheme,'accent');assert.equal(imported.app,undefined);assert.equal(imported.pending.size,0);assert.equal(fetches,0);assert.deepEqual(imported.calls,[]);
});
