#version 300 es
precision highp float;
// One thing that stands on the wall: how high, how high it stands for itself, how far its shadow has already travelled, and what is lit from behind.
in vec2 vUv; in float vFar; uniform sampler2D uMask; uniform float uThick, uPins, uBack; out vec4 o;
void main(){ float c = texture(uMask, vUv).r, h = c * uThick / 50.; o = vec4(h, uPins * h, c > .2 ? vFar / 255. : 0., c * uBack); }
