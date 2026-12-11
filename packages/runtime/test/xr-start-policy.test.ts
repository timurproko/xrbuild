import { test } from 'node:test';
import assert from 'node:assert/strict';
import { xrStartupPolicy } from '../src/webxr.ts';
test('packaged mode is authoritative while unmarked and legacy visits retain their behavior', () => {
 assert.deepEqual(xrStartupPolicy('?app-xr=framed',true),{initial:false,sessionGranted:false});
 assert.deepEqual(xrStartupPolicy('?app-xr=enter',false),{initial:true,sessionGranted:true});
 assert.deepEqual(xrStartupPolicy('',false),{initial:false,sessionGranted:true});
 assert.deepEqual(xrStartupPolicy('',true),{initial:true,sessionGranted:true});
 assert.deepEqual(xrStartupPolicy('?xrb-xr=enter',false),{initial:false,sessionGranted:true});
 assert.deepEqual(xrStartupPolicy('?xrb-xr=enter'),{initial:true,sessionGranted:true});
 assert.deepEqual(xrStartupPolicy('?app-xr=enter&app-xr=framed',true),{initial:false,sessionGranted:false});
});
