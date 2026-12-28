import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import fs from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { test } from 'node:test';
import React from 'react';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const { componentApp }=await import(pathToFileURL(createRequire(path.join(process.env.XRB_CORE,'packages/plugin-api/index.ts')).resolve('@xr-build/react/testing')));
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
const all=state=>{const controls=[];state.app.scene.updateMatrixWorld(true);state.app.scene.traverse(o=>{if(o.userData.control===o)controls.push(o);});return controls;};

test('public entry exports scene and controls without running the showcase',async()=>{
 const state=await componentApp(root,{entry:'index.ts'});assert.equal(typeof state.exports.UiKitScene,'function');
 for(const name of ['Board','Button','Slider','Switch','Segmented','Dial','Trackball','Dialog','Label','Icon','GlassEdge','GlassCard'])assert.equal(typeof state.exports[name],'function',name);
 assert.equal(state.exports.uiKitTheme.defaultTheme,'accent');assert.equal(typeof state.exports.UiKitThemeProvider,'function');
 assert.equal(state.app,undefined);assert.equal(state.pending.size,0);assert.deepEqual(state.calls,[]);
});
test('relocated public entry resolves core metadata without checkout-relative traversal',async t=>{
 const relocated=await temporaryDirectory(t,{prefix:'ui-kit-public'});
 await fs.cp(path.join(root,'src'),path.join(relocated,'src'),{recursive:true});
 const state=await componentApp(relocated,{entry:'index.ts'});
 assert.equal(typeof state.exports.UiKitScene,'function');
 assert.deepEqual(Array.from(state.exports.componentLibrary.parameters.theme.options,option=>option.value),['accent','default','glass','hardware']);
 assert.equal(state.app,undefined);assert.equal(state.pending.size,0);assert.deepEqual(state.calls,[]);
});
for(const theme of ['default','accent','glass','hardware'])test(`${theme} component composition retains authored layout, axes, dialog and Interactable policy`,async()=>{
 const state=await componentApp(root);try{
 const {UiKitScene}=await state.importEntry();state.handle.update(React.createElement(UiKitScene,{theme}));await new Promise(r=>setTimeout(r,35));
 const controls=all(state),find=title=>controls.find(c=>c.title.text===title);
 assert.ok(controls.every(c=>c.themeId===theme));
 assert.equal(controls.length,16); // eleven controls plus Dialog's Close, the card button, the card and its two actions
 for(const [name,position]of [['Button (pill)',[-0.215,0.125,0]],['Dialog',[-0.075,0.125,0]],['Switch',[0.075,0.125,0]],['Interactable',[0.215,0.125,0]],['Stepped slider',[-0.19,-0.105,0]],['Slider',[0.19,-0.105,0]],['Trackball',[0,0.018,0.02]],['Segmented',[0,-0.105,0]],['Button (round)',[-0.215,0.018,0]],['Dial',[0.215,0.018,0]]])assert.deepEqual(find(name).getWorldPosition(state.app.camera.position.clone()).toArray(),position,name);
 const mode=controls.find(c=>Array.isArray(c.options));assert.equal(mode.latchSelected,false);assert.equal(mode.title.visible,true,'the axis switcher has its own title');assert.equal(mode.status.visible,true);
 mode.select(2,'hand');assert.equal(find('Trackball').axis,'y');mode.select(2,'hand');assert.equal(find('Trackball').axis,'y');mode.select(0,'mouse');assert.equal(find('Trackball').axis,'free');
 find('Dialog').emit('click',{source:'hand'});assert.equal(find('Dialog Title').isOpen,true);
 assert.equal(find('Dialog Title').body.text,'A sheet 7 cm in front of the board.');
 find('Interactable').set(false,'hand');assert.equal(find('Slider').enabled,false);assert.equal(find('Dialog Title').enabled,true);assert.equal(find('Interactable').status.text,'Off: other controls ignore input');
 const identities=all(state);state.handle.update(React.createElement(UiKitScene,{theme:theme==='default'?'accent':'default'}));await new Promise(r=>setTimeout(r,35));
 assert.deepEqual(all(state),identities);assert.equal(find('Slider').enabled,false);assert.equal(find('Dialog Title').isOpen,true);assert.equal(find('Trackball').axis,'free');
 find('Interactable').set(true,'mouse');assert.equal(find('Slider').enabled,true);assert.equal(find('Interactable').status.text,'On');
 state.tick(1000);state.tick(1016);state.tick(1032);assert.ok(state.classes.has('ready'));assert.equal(state.app.camera.near,0.01);assert.equal(state.app.camera.far,5);
 const targets=controls.flatMap(c=>c.targets);await state.exports.dispose();for(const target of targets)assert.equal(state.app.runtime.interaction.has(target),false);
 }finally{await state.dispose();}
});
test('scenery opt-out removes the board and backdrop throughout theme switches',async()=>{
 const state=await componentApp(root);try{
 const {UiKitScene}=await state.importEntry();
 const update=(theme,scenery)=>state.act(()=>state.handle.update(React.createElement(UiKitScene,{theme,scenery})));
 const scenery=()=>{
  const counts={board:0,backdrop:0};
  state.app.scene.traverse(o=>{
   if(o.constructor.name==='Board')counts.board++;
   if(o.material?.isShaderMaterial&&o.geometry?.parameters?.width===1.6&&o.position.z===-0.35)counts.backdrop++;
  });
  return counts;
 };
 await update('glass');assert.deepEqual(scenery(),{board:1,backdrop:1});
 await update('hardware');assert.deepEqual(scenery(),{board:1,backdrop:0});
 const controls=all(state),targets=controls.flatMap(c=>c.targets.filter(t=>state.app.runtime.interaction.has(t)));
 for(const theme of ['glass','hardware','default','accent','glass']){
  await update(theme,false);
  assert.deepEqual(scenery(),{board:0,backdrop:0});
  assert.deepEqual(all(state),controls);
  assert.ok(controls.every(c=>c.themeId===theme));
  assert.ok(targets.every(t=>state.app.runtime.interaction.has(t)));
 }
 await update('glass');assert.deepEqual(scenery(),{board:1,backdrop:1});
 }finally{await state.dispose();}
});
test('an axis selector title override keeps the original title and status placement',async()=>{
 const state=await componentApp(root);try{
 const {UiKitScene}=await state.importEntry();
 const mode=all(state).find(c=>c.title.text==='Segmented');
 const trackball=all(state).find(c=>c.title.text==='Trackball');
 await state.act(()=>state.handle.update(React.createElement(UiKitScene,{segmentedTitle:'Orientation axis'})));
 const renamed=all(state).find(c=>c.title.text==='Orientation axis');
 assert.deepEqual(renamed.title.position.toArray(),mode.title.position.toArray());
 assert.ok(renamed.title.position.y<0,'title remains below the selector');
 assert.deepEqual(renamed.status.position.toArray(),mode.status.position.toArray());
 assert.deepEqual(Array.from(renamed.options),['Full','X','Y','Z']);
 renamed.select(2,'hand');assert.equal(trackball.axis,'y');
 }finally{await state.dispose();}
});
test('an axis selector keeps the chosen axis when only its title changes',async()=>{
 // A new title rebuilds the selector, but not the trackball: Full only does something if the selector no longer claims it.
 const state=await componentApp(root);try{
 const {UiKitScene}=await state.importEntry();
 const trackball=all(state).find(c=>c.title.text==='Trackball');
 all(state).find(c=>c.title.text==='Segmented').select(2,'hand');assert.equal(trackball.axis,'y');
 await state.act(()=>state.handle.update(React.createElement(UiKitScene,{segmentedTitle:'Orientation axis'})));
 const renamed=all(state).find(c=>c.title.text==='Orientation axis');
 assert.equal(renamed.index,2,'the selector starts on the axis the trackball uses');
 renamed.select(0,'hand');assert.equal(trackball.axis,'free','Full takes effect');
 }finally{await state.dispose();}
});
for(const glassCard of [undefined,false])test(`reveal and stepper with Glass card ${glassCard===false?'omitted':'shown by default'}`,async()=>{
 const state=await componentApp(root);try{
 const {UiKitScene}=await state.importEntry();
 const stepper={title:'Stepper',labels:['Pose','Mesh','Both'],labelSide:'none'};
 await state.act(()=>state.handle.update(React.createElement(UiKitScene,{reveal:true,glassCard,stepper})));
 const controls=all(state),find=title=>controls.find(c=>c.title.text===title);
 const demo=controls.filter(c=>c.title.text==='Glass card');
 assert.equal(demo.length,glassCard===false?0:2,'scene contains both the button and card, or neither');
 assert.equal(controls.length,glassCard===false?12:16,'omitting the demo removes its two actions too');
 const start=find('Dial').position.length();assert.ok(start>0.3,'the dial starts outside its place');
 let t=1000;state.tick(t);for(let i=0;i<30;i++)state.tick(t+=16);
 assert.equal(find('Dial').position.length(),start,'the demo keeps its stagger slot even when omitted');
 for(let i=0;i<90;i++)state.tick(t+=16);
 for(const c of controls.filter(c=>c.title.text))assert.ok(c.position.length()<1e-9,`${c.title.text} settled`); // the Dialog's own Close button keeps its place in the sheet
 assert.deepEqual(find('Dial').getWorldPosition(state.app.camera.position.clone()).toArray(),[0.215,0.018,0]);
 const slider=find('Stepper');assert.equal(slider.status.text,'Pose');assert.equal(slider.children.filter(o=>o.constructor.name==='Label'&&o!==slider.title&&o!==slider.status).length,0,'no step names drawn');
 find('Interactable').set(false,'mouse');assert.equal(slider.enabled,false);
 find('Interactable').set(true,'mouse');assert.equal(slider.enabled,true);
 find('Dialog').emit('click',{source:'mouse'});assert.equal(find('Dialog Title').isOpen,true);
 if(demo.length){
  const [button,card]=demo;
  assert.deepEqual(button.getWorldPosition(state.app.camera.position.clone()).toArray(),[0.105,0.018,0]);
  assert.equal(card.visible,false);
  await state.act(()=>button.emit('click',{source:'mouse'}));assert.equal(card.visible,true);
  await state.act(()=>card.actions[0].emit('click',{source:'mouse'}));assert.equal(card.visible,false);
 }
 }finally{await state.dispose();}
});
