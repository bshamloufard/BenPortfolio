// The first kind of game most people write, played with the ribbon.

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
// Left alone it starts part-way through a good run. Each leg is a direction and a share of the board.
const RUN = [
  [1, 0, 0.32],
  [0, 1, 0.34],
  [-1, 0, 0.17],
  [0, 1, 0.34],
  [1, 0, 0.36],
  [0, -1, 0.52],
  [1, 0, 0.17],
  [0, 1, 0.22],
];

export class Snake {
  constructor(cols, rows, random = Math.random) {
    Object.assign(this, { cols, rows, random });
    this.reset();
  }
  reset(manual = false) {
    const { cols, rows } = this;
    let path = Array.from({ length: 9 }, (_, i) => [i - 7, Math.floor(rows / 2)]),
      dir = [1, 0];
    if (!manual) {
      path = [[Math.max(1, Math.round(cols * 0.13)), Math.max(1, Math.round(rows * 0.14))]];
      for (const [x, y, share] of RUN)
        for (let n = Math.max(2, Math.round(share * (x ? cols : rows))); n--;) {
          const [c, r] = path.at(-1);
          if (c + x >= 0 && c + x < cols && r + y >= 0 && r + y < rows) {
            path.push([c + x, r + y]);
            dir = [x, y];
          }
        }
    }
    Object.assign(this, { path, dir, queue: [], t: 0, grow: 0, eaten: 0, manual, over: false });
    this.serve();
  }
  resize(cols, rows) {
    if (cols === this.cols && rows === this.rows) return;
    const { manual } = this;
    Object.assign(this, { cols, rows });
    this.reset();
    if (manual) this.onstop?.();
  }
  get head() {
    return this.path.at(-1);
  }
  taken([c, r], skipTail = 1) {
    return this.path.some((p, i) => i >= skipTail && p[0] === c && p[1] === r);
  }
  open(c) {
    // The last cell is about to be free, unless the ribbon is still growing.
    return c[0] >= 0 && c[1] >= 0 && c[0] < this.cols && c[1] < this.rows && !this.taken(c, this.grow > 0 ? 0 : 1);
  }
  serve() {
    for (let tries = 0; tries < 200; tries++) {
      const c = [1 + Math.floor(this.random() * (this.cols - 2)), 1 + Math.floor(this.random() * (this.rows - 2))];
      if (!this.taken(c, 0) && Math.abs(c[0] - this.head[0]) + Math.abs(c[1] - this.head[1]) > 3) {
        this.food = c;
        return;
      }
    }
    this.food = [1, 1];
  }
  steer(x, y) {
    const last = this.queue.at(-1) || this.dir;
    if ((last[0] === -x && last[1] === -y) || (last[0] === x && last[1] === y)) return;
    if (this.queue.length < 3) this.queue.push([x, y]);
  }
  // Breadth-first search to the next piece; if there is no way through, take the roomiest turn.
  think() {
    const key = c => c[0] + c[1] * this.cols,
      seen = new Map([[key(this.head), null]]),
      queue = [this.head];
    while (queue.length) {
      const c = queue.shift();
      if (c[0] === this.food[0] && c[1] === this.food[1]) {
        let at = c,
          from;
        while ((from = seen.get(key(at))) && from !== this.head) at = from;
        return [at[0] - this.head[0], at[1] - this.head[1]];
      }
      for (const [x, y] of DIRS) {
        const n = [c[0] + x, c[1] + y];
        if (this.open(n) && !seen.has(key(n))) {
          seen.set(key(n), c);
          queue.push(n);
        }
      }
    }
    const room = d => {
      const q = [[this.head[0] + d[0], this.head[1] + d[1]]],
        hit = new Set();
      if (!this.open(q[0])) return -1;
      while (q.length && hit.size < 80) {
        const c = q.shift();
        for (const [x, y] of DIRS) {
          const n = [c[0] + x, c[1] + y],
            k = key(n);
          if (this.open(n) && !hit.has(k)) {
            hit.add(k);
            q.push(n);
          }
        }
      }
      return hit.size;
    };
    return DIRS.filter(d => d[0] !== -this.dir[0] || d[1] !== -this.dir[1])
      .map(d => [room(d), d])
      .sort((a, b) => b[0] - a[0])[0][1];
  }
  step(quiet) {
    const turn = this.manual ? this.queue.shift() : this.think();
    if (turn) this.dir = turn;
    const next = [this.head[0] + this.dir[0], this.head[1] + this.dir[1]];
    if (!this.open(next) && this.head[0] >= 0) {
      this.t = 0;
      this.over = true;
      if (!quiet) this.onover?.(this.eaten, this.manual);
      return;
    }
    this.path.push(next);
    if (next[0] === this.food[0] && next[1] === this.food[1]) {
      this.eaten++;
      if (this.manual) this.grow += 2;
      this.serve();
      if (!quiet) this.oneat?.(this.eaten);
    }
    if (this.grow > 0) this.grow--;
    else this.path.shift();
  }
  update(dt) {
    if (this.over) return;
    this.t += dt * (this.manual ? 6.4 : 5);
    while (this.t >= 1 && !this.over) {
      this.t -= 1;
      this.step();
    }
  }
  // Cell centres from tail to head, with both ends part-way between cells.
  line() {
    const p = this.path,
      n = p.length,
      t = this.t,
      a = p[0],
      b = p[1],
      h = p[n - 1],
      out = [];
    if (this.over) return p.map(c => c.slice());
    out.push(this.grow > 0 ? a.slice() : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    for (let i = 1; i < n; i++) out.push(p[i].slice());
    const [x, y] = (this.manual ? this.queue[0] : null) || this.dir;
    out.push([h[0] + x * t * 0.999, h[1] + y * t * 0.999]);
    return out;
  }
}
