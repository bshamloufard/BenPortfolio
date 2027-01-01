#version 300 es
precision highp float;
// Slow water. The map holds, for every spot of the page, where the ink that is there now came from (xy), and how recently
// it was disturbed (z). One small push of a finger is one exact, divergence-free flow: nothing is squeezed, nothing is lost,
// and the same push backwards undoes it. The water has shores: inside them it swirls, along them it slides, past them it is still.
uniform sampler2D uMap; uniform vec2 uSize; uniform vec4 uPush, uShore, uBeach; uniform float uCell, uWide, uCalm, uWake, uPull; out vec4 o;
vec2 ring(vec2 r, float s){ s *= s; return exp(-dot(r, r) / (2. * s)) * (uPush.zw + (uPush.z * r.y - uPush.w * r.x) * vec2(-r.y, r.x) / s); }
float psi(vec2 r, float s){ return exp(-dot(r, r) / (2. * s * s)) * (uPush.z * r.y - uPush.w * r.x); } // ring() is the curl of this
vec2 S(vec2 x){ x = clamp(x, 0., 1.); return x * x * (3. - 2. * x); } vec2 dS(vec2 x){ x = clamp(x, 0., 1.); return 6. * x * (1. - x); }
vec2 wet(vec2 p){ return S((p - uShore.xy) / uBeach.xy) * S((uShore.zw - p) / uBeach.zw); }
vec2 flow(vec2 p){
  vec2 r = p - uPush.xy, a = (p - uShore.xy) / uBeach.xy, b = (uShore.zw - p) / uBeach.zw, m = S(a) * S(b), dm = dS(a) / uBeach.xy * S(b) - S(a) * dS(b) / uBeach.zw;
  return m.x * m.y * (ring(r, uWide) * .9 + ring(r, uWide * 2.4) * .1) + vec2(m.x * dm.y, -dm.x * m.y) * (psi(r, uWide) * .9 + psi(r, uWide * 2.4) * .1);
}
// a sharper look-up than the hardware's, so that hundreds of pushes do not wash the map out
vec4 look(vec2 uv){
  vec2 n = uSize / uCell, p = uv * n - .5, f = fract(p); p -= f;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w = w1 + w2, c = (p + .5 + w2 / w) / n, a = (p - .5) / n, b = (p + 2.5) / n;
  vec4 v = texture(uMap, c) * w.x * w.y + texture(uMap, vec2(c.x, a.y)) * w.x * w0.y + texture(uMap, vec2(c.x, b.y)) * w.x * w3.y + texture(uMap, vec2(a.x, c.y)) * w0.x * w.y + texture(uMap, vec2(b.x, c.y)) * w3.x * w.y;
  return v / (w.x * w.y + w.x * (w0.y + w3.y) + (w0.x + w3.x) * w.y);
}
void main(){
  vec2 p = gl_FragCoord.xy * uCell, w = flow(p - .5 * flow(p)), in1 = wet(p); vec4 m = look((p - w) / uSize);
  m.xy = (m.xy - w) * uPull; m.z = clamp(m.z, 0., 1.) * uCalm; m.z += (1. - m.z) * min(1., length(ring(p - uPush.xy, uWide * .5)) * in1.x * in1.y * uWake); o = m;
}
