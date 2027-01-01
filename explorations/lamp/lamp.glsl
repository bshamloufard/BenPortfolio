#version 300 es
precision highp float;
// Two lamps hang over the page, and one word hangs in between.
// The page is a field of pinholes, and every dot is the lamp as it looks from exactly that spot: smaller when
// it is far away or seen at an angle, and cut by whatever letter stands in the way. Nobody draws the shadow or
// its soft edge, and nobody picks a dot size. At night the letters are holes, and the same lamps shine through.
uniform vec2 uRes, uGain, uTurn;              // dot gain and screen angle of each lamp
uniform float uDpr, uPitch, uPlate, uMaskScale, uFall, uNight, uLeak;
uniform sampler2D uMask;
uniform vec4 uLamp[2], uBox[8]; uniform vec2 uHush[8]; uniform int uBoxes;
uniform vec3 uPal[4];
out vec4 o;

float hole(vec2 c, vec2 u, vec4 L, float r) {
  float s = uPlate / L.z; vec2 x = mix(c, L.xy + u * L.w, s);                     // where that ray crosses the plate
  float lod = log2(max(L.w * s / r * uMaskScale / uDpr, 1e-3));
  return textureLod(uMask, x / uRes, max(lod, 0.)).r;
}
float seen(vec4 L, float gain, float turn, vec2 p) {
  float cs = cos(turn), sn = sin(turn); mat2 R = mat2(cs, -sn, sn, cs);
  vec2 b = floor(R * p / uPitch - .5); float l = 0.;
  for (int j = 0; j < 4; j++) {
    vec2 c = ((b + vec2(j & 1, j >> 1) + .5) * uPitch) * R, d = c - .5 * (uLamp[0].xy + uLamp[1].xy);
    float cos2 = L.z * L.z / (dot(d, d) + L.z * L.z), r = uPitch * gain * pow(cos2, uFall);
    float q = 0.; for (int i = 0; i < uBoxes; i++) { vec2 e = max(max(uBox[i].xy - c, c - uBox[i].zw), 0.); q += uHush[i].x * exp(-max(length(e) - 6., 0.) / uHush[i].y); }
    float clear = min(q, 1.);                                                 // the field thins out towards the small print
    r = mix(r, uNight > .5 ? 0. : uPitch * .9, clear); if (r < .05) continue;
    vec2 u = (p - c) / r; float aa = 1. / (uDpr * r), disc = clamp((1. - length(u)) / aa + .5, 0., 1.);
    if (disc <= 0.) continue;
    float m = hole(c, u, L, r) * (1. - clear);
    // at night a little light comes through the plate itself
    float leak = uNight * clamp((uLeak - length(u)) / aa + .5, 0., 1.);
    l = max(l, disc * max(mix(1. - m, m, uNight), leak));
  }
  return l;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  float a = seen(uLamp[0], uGain.x, uTurn.x, p), b = seen(uLamp[1], uGain.y, uTurn.y, p);
  float both = min(a, b), any_ = max(a, b);                                   // overprint by coverage: where the dots agree, nothing but ink and paper
  o = vec4(uPal[0] * (1. - any_) + uPal[1] * (a - both) + uPal[2] * (b - both) + uPal[3] * both, 1.);
}
