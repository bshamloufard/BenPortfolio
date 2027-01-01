#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uDpr, uPitch, uPlate, uMaskScale, uFall, uNight;
uniform sampler2D uMask;
uniform vec4 uLamp[2];   // x, y, height, radius in css px
uniform vec2 uGain;
uniform vec3 uPal[4];
out vec4 o;

// The lamp, as it looks from the centre of one cell, drawn inside that cell.
float seen(vec4 L, float gain, vec2 p, vec2 c) {
  vec2 d = c - L.xy;
  float cos2 = L.z * L.z / (dot(d, d) + L.z * L.z);
  float r = uPitch * gain * pow(cos2, uFall);
  vec2 u = (p - c) / r;
  float aa = 1. / (uDpr * r);
  float disc = clamp((1. - length(u)) / aa + .5, 0., 1.);
  if (disc <= 0.) return 0.;
  float s = uPlate / L.z;                       // where the ray crosses the letters
  vec2 x = mix(c, L.xy + u * L.w, s);
  float lod = log2(max(L.w * s / r * uMaskScale / uDpr, 1e-3));
  float m = textureLod(uMask, x / uRes, max(lod, 0.)).r;
  return disc * mix(1. - m, m, uNight);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 b = floor(p / uPitch - .5);
  vec2 l = vec2(0.);
  for (int j = 0; j < 4; j++) {
    vec2 c = (b + vec2(j & 1, j >> 1) + .5) * uPitch;
    l = max(l, vec2(seen(uLamp[0], uGain.x, p, c), seen(uLamp[1], uGain.y, p, c)));
  }
  vec3 col = mix(mix(uPal[0], uPal[1], l.x), mix(uPal[2], uPal[3], l.x), l.y);
  o = vec4(col, 1.);
}
