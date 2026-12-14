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
 for(const name of ['Board','Button','Slider','Switch','Segmented','Dial','Trackball','Dialog','Label','Icon','GlassEdge','GuideBar','GlassCard'])assert.equal(typeof state.exports[name],'function',name);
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
 assert.equal(controls.length,20); // eleven top-level controls plus Dialog's owned Close; the guide bar and card buttons, the bar (Next, chevron) and the card (two actions)
 for(const [name,position]of [['Button (pill)',[-0.215,0.125,0]],['Dialog',[-0.075,0.125,0]],['Switch',[0.075,0.125,0]],['Interactable',[0.215,0.125,0]],['Stepped slider',[-0.19,-0.105,0]],['Slider',[0.19,-0.105,0]],['Trackball',[0,0.018,0.02]],['Segmented',[0,-0.105,0]],['Button (round)',[-0.215,0.018,0]],['Dial',[0.215,0.018,0]]])assert.deepEqual(find(name).getWorldPosition(state.app.camera.position.clone()).toArray(),position,name);
 const mode=controls.find(c=>Array.isArray(c.options));assert.equal(mode.latchSelected,false);assert.equal(mode.title.visible,true,'the axis switcher has its own title');assert.equal(mode.status.visible,true);
 mode.select(2,'hand');assert.equal(find('Trackball').axis,'y');mode.select(2,'hand');assert.equal(find('Trackball').axis,'y');mode.select(0,'mouse');assert.equal(find('Trackball').axis,'free');
 find('Dialog').emit('click',{source:'hand'});assert.equal(find('Dialog Title').isOpen,true);
 find('Interactable').set(false,'hand');assert.equal(find('Slider').enabled,false);assert.equal(find('Dialog Title').enabled,true);assert.equal(find('Interactable').status.text,'Off: other controls ignore input');
 const identities=all(state);state.handle.update(React.createElement(UiKitScene,{theme:theme==='default'?'accent':'default'}));await new Promise(r=>setTimeout(r,35));
 assert.deepEqual(all(state),identities);assert.equal(find('Slider').enabled,false);assert.equal(find('Dialog Title').isOpen,true);assert.equal(find('Trackball').axis,'free');
 find('Interactable').set(true,'mouse');assert.equal(find('Slider').enabled,true);assert.equal(find('Interactable').status.text,'On');
 state.tick(1000);state.tick(1016);state.tick(1032);assert.ok(state.classes.has('ready'));assert.equal(state.app.camera.near,0.01);assert.equal(state.app.camera.far,5);
 const targets=controls.flatMap(c=>c.targets);await state.exports.dispose();for(const target of targets)assert.equal(state.app.runtime.interaction.has(target),false);
 }finally{await state.dispose();}
});
test('reveal: controls start outside the view and settle in their places; a hidden-name stepper keeps its status',async()=>{
 const state=await componentApp(root);try{
 const {UiKitScene}=await state.importEntry();
 state.handle.update(React.createElement(UiKitScene,{reveal:true,stepper:{title:'Stepper',labels:['Pose','Mesh','Both'],labelSide:'none'}}));await new Promise(r=>setTimeout(r,35));
 const controls=all(state),find=title=>controls.find(c=>c.title.text===title);
 const start=find('Dial').position.length();assert.ok(start>0.3,'the dial starts outside its place');
 let t=1000;for(let i=0;i<120;i++)state.tick(t+=16);
 for(const c of controls.filter(c=>c.title.text))assert.ok(c.position.length()<1e-9,`${c.title.text} settled`); // the Dialog's own Close button keeps its place in the sheet
 assert.deepEqual(find('Dial').getWorldPosition(state.app.camera.position.clone()).toArray(),[0.215,0.018,0]);
 const stepper=find('Stepper');assert.equal(stepper.status.text,'Pose');assert.equal(stepper.children.filter(o=>o.constructor.name==='Label'&&o!==stepper.title&&o!==stepper.status).length,0,'no step names drawn');
 }finally{await state.dispose();}
});

test('Clear accumulates at 60 fps, holds its check through exit and starts cleanly on replay',async()=>{
  const state=await componentApp(root);
  try {
    const controls=all(state), toggle=controls.find(c=>c.title.text==='Guide bar'), bar=controls.find(c=>c.nextButton);
    let t=1000;
    const settle=()=>new Promise(r=>setTimeout(r,35));
    const frames=async n=>{for(let i=0;i<n;i++)state.tick(t+=1000/60);await settle();};
    async function clear(){
      toggle.emit('click',{source:'mouse'});await settle();
      bar.emit('next',{source:'mouse'});await settle();
      assert.equal(bar.progressValue,0);await frames(120);
      assert.ok(Math.abs(bar.progressValue-0.5)<0.03,'sub-percent increments accumulate');
    }
    state.tick(t);await clear();await frames(123);
    assert.equal(bar.progressValue,1);await frames(60);
    assert.equal(bar.progressValue,1);assert.equal(bar.isShown,true);
    await frames(90);assert.equal(bar.visible,false);assert.equal(bar.progressValue,1);
    await clear();assert.equal(bar.isShown,true);
  } finally {await state.dispose();}
});
