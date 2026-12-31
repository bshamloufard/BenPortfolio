// Touching the silk sends a wave along it, like a plucked string.

const { exp, max, min } = Math,
  BEAT = 1 / 240,
  DRAG = exp(-3.4 * BEAT);

export class Ripple {
  constructor(M) {
    this.M = M;
    this.bend = new Float32Array(M * 2); // how far each point is from where it should lie, across and down
    this.sway = new Float32Array(M * 2); // how fast it is moving
    this.at = new Float32Array(M * 2);
    this.owed = 0;
  }
  still() {
    this.bend.fill(0);
    this.sway.fill(0);
    this.at.fill(0);
    this.owed = 0;
  }
  // The wave always runs in steps of 1/240 s. Stepped by the display's own uneven beat (16, 17, 17 ms), a string gains
  // energy from it until it flies apart. What is left of the frame is carried on at the present speed.
  update(dt, pull) {
    const { M, bend, sway, at } = this;
    for (this.owed += dt; this.owed > BEAT / 2; this.owed -= BEAT) {
      for (let k = 0; k < M; k++)
        for (let c = 0; c < 2; c++) {
          const o = k * 2 + c,
            a = bend[max(0, k - 1) * 2 + c],
            b = bend[min(M - 1, k + 1) * 2 + c];
          sway[o] = (sway[o] + ((a + b - 2 * bend[o]) * 44000 - bend[o] * 34) * BEAT) * DRAG;
        }
      for (let o = 0; o < M * 2; o++) bend[o] += sway[o] * BEAT;
      if (pull)
        for (let k = max(0, pull.k - 40); k < min(M, pull.k + 41); k++) {
          const f = exp(-(((k - pull.k) / 15) ** 2));
          for (let c = 0; c < 2; c++) {
            bend[k * 2 + c] += (pull.by[c] * f - bend[k * 2 + c]) * f * 0.3;
            sway[k * 2 + c] *= 1 - f * 0.5;
          }
        }
    }
    for (let o = 0; o < M * 2; o++) at[o] = bend[o] + sway[o] * this.owed;
    return at;
  }
}
