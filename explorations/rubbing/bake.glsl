#version 300 es
precision highp float;
// Once per cover: from a height map to how hard it presses the paper against the lead. Raised iron presses,
// its edges most of all, and right next to an edge the paper bridges the gap and stays clean.
uniform sampler2D uPlate; uniform float uN; out vec4 o;
float press(float h, float hb){ return clamp(.13 + .87 * h + .75 * (h - hb), .025, 1.14) / 1.15; }
void main(){
  vec2 uv = vec2(gl_FragCoord.x, gl_FragCoord.y) / uN; vec4 a = textureLod(uPlate, uv, 0.), b = textureLod(uPlate, uv, 2.6);
  o = vec4(press(a.r, b.r), a.g, press(a.b, b.b), 1.);
}
