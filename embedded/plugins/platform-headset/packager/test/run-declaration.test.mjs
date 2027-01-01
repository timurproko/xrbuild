// Headset's Run parameters are declared through the public plugin API's version-one Run declaration and published by its
// packager factory unchanged; the check is the public one, with Headset's reviewed `headset` compatibility admission.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import {RUN_DECLARATION} from '../src/run-declaration.mjs';
import {createPackager} from '../src/packager.mjs';

const api=await import(pathToFileURL(process.env.XRB_PLUGIN_API??path.join(process.env.XRB_CORE??path.resolve(import.meta.dirname,'../../../../..'),'packages/plugin-api/index.ts')).href);
if(!process.env.XRB_PLUGIN_API)throw new Error('Tests require XRB_PLUGIN_API');
const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

test('Headset declares Output, Input, Hand ray, Controller models and Controller ray (summary order) with its conditions, through the public contract',async()=>{
 const checked=api.validateRunDeclaration(RUN_DECLARATION,{admitted:{paths:['headset'],preferences:['dev'],legacyRecords:true}});
 assert.equal(checked.ok,true,JSON.stringify(checked.problems));
 const d=checked.declaration;
 assert.deepEqual(d.parameters.map(p=>[p.id,p.label,p.control,p.default]),[['mode','Output','dropdown','mr'],['inputs','Input','multi-select',['hand','controller']],['handRay','Hand ray','switch',false],['controllerModels','Controller models','dropdown','realistic'],['controllerRay','Controller ray','switch',true],['dev','Dev server','switch',false]]);
 assert.deepEqual(d.parameters[3].options.map(o=>o.value),['off','simple','realistic']);
 assert.deepEqual(d.parameters[3].visibleWhen,{includes:[{param:'inputs'},'controller']});
 assert.deepEqual(d.parameters[0].options.map(o=>o.value),['mr','vr']);
 assert.deepEqual(d.parameters[2].visibleWhen,{includes:[{param:'inputs'},'hand']});
 // A realistic model without its ray: on unless stored false, only while Controllers is selected, in the Pointer tab.
 assert.deepEqual([d.parameters[4].visibleWhen,d.parameters[4].placement,d.parameters[4].binding,d.parameters[4].summary],[{includes:[{param:'inputs'},'controller']},'pointer',{path:'headset.controllerRay',elideDefault:true},false]);
 // The Pointer tab holds the rays' look, shown when a hand or a controller points. The Hands tab holds the Hands preset's layers; the headset's own WebXR hands are the tracker.
 assert.deepEqual(d.tabs.map(t=>t.feature),['pointer','hands','controller-left','controller-right']);
 assert.equal(api.validateRunDeclaration(RUN_DECLARATION).ok,false,'its compatibility bindings need core review');
 assert.ok(Object.isFrozen(RUN_DECLARATION));
});
test('the packager factory publishes the declaration without any setup, device or config activity',async t=>{
 const root=await temporaryDirectory(t,{prefix:'headset-run'});
 const core=path.join(root,'core'),workspace=path.join(root,'user'),sourceRoot=path.join(core,'embedded/plugins/platform-headset'),config=path.join(workspace,'config/plugins/platform-headset');
 await fs.mkdir(sourceRoot,{recursive:true});await fs.mkdir(config,{recursive:true});
 const before=await fs.readdir(root,{recursive:true});
 const p=await createPackager({core,workspace,plugin:{id:'platform-headset',origin:'bundled',sourceRoot},config:{file:path.join(config,'config.json'),values:{}}},{loadToolchain:async()=>assert.fail('no toolchain at discovery')});
 assert.deepEqual(await fs.readdir(root,{recursive:true}),before,'nothing is written');
 assert.equal(p.run,RUN_DECLARATION);
 assert.equal(p.target,'webxr');
});
