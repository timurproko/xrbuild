// AMD FidelityFX Super Resolution 1 (FSR1) in GLSL ES 3.00 for the runtime's Upscale enlarge step: EASU (edge-adaptive
// spatial upscaling) and RCAS (robust contrast-adaptive sharpening). Written from AMD's published FSR1 algorithm
// (ffx_fsr1.h) with texelFetch in place of the gather reads WebGL 2 lacks; it carries AMD's MIT notice:
//
// Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.
//
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
// rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
// Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
// WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
// COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

/** RCAS attenuation in stops: 0 is the sharpest. 0.4 is @pmndrs/upscaler's default sharpness of 0.8 (stops = 2 * (1 - sharpness)). */
export const RCAS_ATTENUATION_STOPS = 0.4;

/** Both passes work on display colour (after tone mapping and the output colour space), the range FSR1 is defined on. */
export const EASU_FRAGMENT = `
uniform sampler2D colour; uniform vec2 sourceSize; uniform vec2 outputSize; varying vec2 vUv;
vec3 easuLoad(ivec2 p) { return texelFetch(colour, clamp(p, ivec2(0), ivec2(sourceSize) - 1), 0).rgb; }
float easuLuma(vec3 c) { return .5 * c.r + c.g + .5 * c.b; }
void easuSet(inout vec2 dir, inout float len, float w, float lA, float lB, float lC, float lD, float lE) {
  float lenX = max(abs(lD - lC), abs(lC - lB));
  float dirX = lD - lB;
  dir.x += dirX * w;
  lenX = clamp(abs(dirX) / max(lenX, 1e-5), 0., 1.); lenX *= lenX; len += lenX * w;
  float lenY = max(abs(lE - lC), abs(lC - lA));
  float dirY = lE - lA;
  dir.y += dirY * w;
  lenY = clamp(abs(dirY) / max(lenY, 1e-5), 0., 1.); lenY *= lenY; len += lenY * w;
}
void easuTap(inout vec3 aC, inout float aW, vec2 off, vec2 dir, vec2 len, float lob, float clp, vec3 c) {
  vec2 v = vec2(off.x * dir.x + off.y * dir.y, off.x * -dir.y + off.y * dir.x) * len;
  float d2 = min(dot(v, v), clp);
  float wB = .4 * d2 - 1.;
  float wA = lob * d2 - 1.;
  wB *= wB; wA *= wA;
  wB = 25. / 16. * wB - (25. / 16. - 1.);
  float w = wB * wA;
  aC += c * w; aW += w;
}
void main() {
  vec2 pp = gl_FragCoord.xy * sourceSize / outputSize - .5;
  vec2 fp = floor(pp);
  pp -= fp;
  ivec2 ip = ivec2(fp);
  // 12 taps: b c / e f g h / i j k l / n o, f at the texel left of and below the output pixel's centre.
  vec3 cB = easuLoad(ip + ivec2(0, -1)), cC = easuLoad(ip + ivec2(1, -1));
  vec3 cE = easuLoad(ip + ivec2(-1, 0)), cF = easuLoad(ip), cG = easuLoad(ip + ivec2(1, 0)), cH = easuLoad(ip + ivec2(2, 0));
  vec3 cI = easuLoad(ip + ivec2(-1, 1)), cJ = easuLoad(ip + ivec2(0, 1)), cK = easuLoad(ip + ivec2(1, 1)), cL = easuLoad(ip + ivec2(2, 1));
  vec3 cN = easuLoad(ip + ivec2(0, 2)), cO = easuLoad(ip + ivec2(1, 2));
  float lB = easuLuma(cB), lC = easuLuma(cC), lE = easuLuma(cE), lF = easuLuma(cF), lG = easuLuma(cG), lH = easuLuma(cH);
  float lI = easuLuma(cI), lJ = easuLuma(cJ), lK = easuLuma(cK), lL = easuLuma(cL), lN = easuLuma(cN), lO = easuLuma(cO);
  vec2 dir = vec2(0.); float len = 0.;
  easuSet(dir, len, (1. - pp.x) * (1. - pp.y), lB, lE, lF, lG, lJ);
  easuSet(dir, len, pp.x * (1. - pp.y), lC, lF, lG, lH, lK);
  easuSet(dir, len, (1. - pp.x) * pp.y, lF, lI, lJ, lK, lN);
  easuSet(dir, len, pp.x * pp.y, lG, lJ, lK, lL, lO);
  float dirR = dot(dir, dir);
  bool still = dirR < 1. / 32768.;
  dirR = still ? 1. : inversesqrt(dirR);
  dir.x = still ? 1. : dir.x;
  dir *= dirR;
  len *= .5; len *= len;
  float stretch = dot(dir, dir) / max(abs(dir.x), abs(dir.y));
  vec2 len2 = vec2(1. + (stretch - 1.) * len, 1. - .5 * len);
  float lob = .5 + ((1. / 4. - .04) - .5) * len;
  float clp = 1. / lob;
  vec3 min4 = min(min(cF, cG), min(cJ, cK)), max4 = max(max(cF, cG), max(cJ, cK));
  vec3 aC = vec3(0.); float aW = 0.;
  easuTap(aC, aW, vec2(0., -1.) - pp, dir, len2, lob, clp, cB);
  easuTap(aC, aW, vec2(1., -1.) - pp, dir, len2, lob, clp, cC);
  easuTap(aC, aW, vec2(-1., 1.) - pp, dir, len2, lob, clp, cI);
  easuTap(aC, aW, vec2(0., 1.) - pp, dir, len2, lob, clp, cJ);
  easuTap(aC, aW, vec2(0., 0.) - pp, dir, len2, lob, clp, cF);
  easuTap(aC, aW, vec2(-1., 0.) - pp, dir, len2, lob, clp, cE);
  easuTap(aC, aW, vec2(1., 1.) - pp, dir, len2, lob, clp, cK);
  easuTap(aC, aW, vec2(2., 1.) - pp, dir, len2, lob, clp, cL);
  easuTap(aC, aW, vec2(2., 0.) - pp, dir, len2, lob, clp, cH);
  easuTap(aC, aW, vec2(1., 0.) - pp, dir, len2, lob, clp, cG);
  easuTap(aC, aW, vec2(1., 2.) - pp, dir, len2, lob, clp, cO);
  easuTap(aC, aW, vec2(0., 2.) - pp, dir, len2, lob, clp, cN);
  gl_FragColor = vec4(min(max4, max(min4, aC / aW)), 1.);
}`;

/**
 * RCAS as a colour read for the last pass: `rcasRead(uv)` sharpens the EASU result from the `colour` uniform. The post-processing
 * (output grain) runs on what it returns, so the grain is not sharpened.
 */
export const RCAS_GLSL = `
uniform vec2 rcasTexel; uniform float rcasCon;
vec3 rcasTap(vec2 uv) { return clamp(texture2D(colour, uv).rgb, 0., 1.); }
vec4 rcasRead(vec2 uv) {
  vec3 b = rcasTap(uv + vec2(0., -rcasTexel.y)), d = rcasTap(uv + vec2(-rcasTexel.x, 0.)), e = rcasTap(uv);
  vec3 f = rcasTap(uv + vec2(rcasTexel.x, 0.)), h = rcasTap(uv + vec2(0., rcasTexel.y));
  vec3 mn4 = min(min(b, d), min(f, h)), mx4 = max(max(b, d), max(f, h));
  vec3 hitMin = min(mn4, e) / (4. * max(mx4, 1e-5));
  vec3 hitMax = (1. - max(mx4, e)) / min(4. * mn4 - 4., -1e-5);
  vec3 lobes = max(-hitMin, hitMax);
  float lobe = max(-.1875, min(max(lobes.r, max(lobes.g, lobes.b)), 0.)) * rcasCon;
  return vec4((lobe * (b + d + h + f) + e) / (4. * lobe + 1.), 1.);
}`;
