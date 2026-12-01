import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refineHandStep, HAND_ANGLE_LIMITS, type RefinerState } from '../src/hand-refiner.ts';
import { providerFrame } from './hand-provider-fixtures.ts';
import { JOINT_GROUPS } from '../../sdk/test/stability.ts';

for(const side of ['left','right'] as const) for(const turned of [false,true]) {
  test(`provider-convention ${side}, rotated=${turned}: positive feasible palmward curl`,()=>{
    let state:RefinerState|null=null;
    for(let i=0;i<45;i++) {
      const frame=providerFrame(i*20,side,true,turned), result=refineHandStep(frame,state,{graceMs:250});
      assert.ok(result.available);
      state=result.state;
    }
    for(let k=1;k<4;k++) {
      const angle=state!.pose.fingers[1][k];
      assert.ok(angle>.15,`index flexion ${k}: ${angle}`);
      assert.ok(angle>=HAND_ANGLE_LIMITS[1][k][0] && angle<=HAND_ANGLE_LIMITS[1][k][1]);
    }
    const result=refineHandStep(providerFrame(900,side,true,turned),state,{graceMs:250});
    assert.ok(result.available);
    // Rotated dorsal normal R*[0,0,1] = [.6,-.64,.48], otherwise [0,0,1].
    const dorsal=turned ? [.6,-.64,.48] : [0,0,1];
    const palmward=result.joints[8].reduce((s,v,k)=>s+(v-result.joints[5][k])*dorsal[k],0);
    assert.ok(palmward<-.025,`tip must curl palmward, not dorsal: ${palmward}`);
  });
}
for(const side of ['left','right'] as const) for(const curled of [false,true]) test(`independent provider shape ${side}, curled=${curled}: all group RMS below 3 mm`,()=>{
  let state:RefinerState|null=null;
  const squared=Object.fromEntries(Object.keys(JOINT_GROUPS).map(k=>[k,[] as number[]]));
  for(let i=0;i<35;i++) {
    const frame=providerFrame(i*20,side,curled),r=refineHandStep(frame,state,{graceMs:250});assert.ok(r.available);state=r.state;
    if(!state.calibrationStages.some(s=>s!=='fallback')) continue;
    for(const [name,ids] of Object.entries(JOINT_GROUPS)) for(const j of ids) squared[name].push(r.joints[j].reduce((s,v,k)=>s+(v-frame.joints[j][k])**2,0));
  }
  for(const [name,xs] of Object.entries(squared)) {assert.ok(xs.length>0);assert.ok(Math.sqrt(xs.reduce((s,v)=>s+v,0)/xs.length)<.003,name);}
});
