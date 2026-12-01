/** Independent provider geometry: embedded/plugins/input-hands/src/synthetic.cpp pose()/generate().
 * That source authors planar LEFT points, then mirrors X for RIGHT, in panel metres.
 * Curl below is independently authored anatomy, not a pose the native provider currently generates.
 * No refiner/FK imports: this fixture must not repeat its sign convention by construction. */
import type { Point, RawRefinerFrame, HandSide } from '../src/hand-refiner.ts';
const LEFT: readonly Point[] = [
  [0,0,0],[.018,.018,0],[.035,.034,0],[.050,.045,0],[.060,.057,0],
  [.025,.045,0],[.025,.080,0],[.025,.103,0],[.025,.122,0],
  [0,.050,0],[0,.090,0],[0,.115,0],[0,.140,0],
  [-.023,.044,0],[-.023,.080,0],[-.023,.103,0],[-.023,.121,0],
  [-.043,.034,0],[-.047,.060,0],[-.050,.078,0],[-.052,.094,0],
];
export function providerFrame(time=0, side:HandSide='right', curled=false, turned=false):RawRefinerFrame {
  const points=LEFT.map(p=>[...p] as [number,number,number]);
  if(curled) {
    // Fingers +Y, thumb +X on the left / -X on the right => dorsal +Z on both.
    // Independent palmward segment directions: rotations about X towards -Z.
    let theta=0;
    for(let k=0;k<3;k++) {
      theta += [.4,.7,.5][k];
      const length=[.035,.023,.019][k], prior=points[5+k];
      points[6+k]=[prior[0],prior[1]+length*Math.cos(theta),prior[2]-length*Math.sin(theta)];
    }
  }
  const joints=points.map(([x,y,z]):Point=>{
    x*=side==='left' ? 1 : -1;
    if(turned) { // Proper Y then X rotations, independent of the refiner's quaternion helpers.
      [x,z]=[.8*x+.6*z,-.6*x+.8*z];
      [y,z]=[.6*y-.8*z,.8*y+.6*z];
    }
    return [x+(side==='left' ? -.11 : .11),y-.08,z+.07];
  });
  return {joints,scores:Array(21).fill(1),captureTimeMs:time,handId:side==='left' ? 1 : 2,
    handedness:side,sourceId:'authored-provider',epoch:1,geometryRevision:1};
}
