// The ribbon must be in the same place at the same moment on every display: 60 Hz iPhones, 120 Hz ProMotion screens,
// 144 and 240 Hz monitors, screens that change their rate while you watch, browsers that round every frame to a whole
// millisecond, and machines that miss some. This runs the site on a virtual clock with each beat and compares the
// geometry it sends to the graphics card. It tests timing, not a physical display.
import { expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { engines, selected, serve, open, wait, VIEWS } from './lab.mjs';

const site = await serve('dist', process.env.QA_PORT || 4186), report = [];
const adaptive = time => (time < 2500 ? 120 : time < 4000 ? 60 : time < 5200 ? 80 : time < 7000 ? 144 : 120);
// Hz, or the milliseconds between frames, in turn.
const BEATS = [60, 120, 144, 240, 'adaptive', [16, 17, 17], [8, 8, 9], [4, 4, 4, 5], [1000 / 60, 1000 / 60, 1000 / 30]];

// Keeps the last geometry sent for the big ribbon, and counts how often it is sent. Pictures are not fetched ahead: they
// would arrive in real time, and the frames drawn for them would be counted.
const watch = () => {
  Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  const { prototype } = window.WebGL2RenderingContext || {};
  if (!prototype) return;
  const send = prototype.texSubImage2D;
  window.sent = { pose: null, count: 0 };
  prototype.texSubImage2D = function (...args) {
    if (args[7] === this.FLOAT && args[4] > 300) { window.sent.pose = args[8]; window.sent.count++; }
    return send.apply(this, args);
  };
};
const forward = (page, ms, rate) => page.evaluate(([ms, rate, adaptive]) => {
  const changing = new Function(`return ${adaptive}`)(), { lab } = window, end = lab.now + ms;
  const wait = () => (Array.isArray(rate) ? rate[(lab.beat = (lab.beat ?? -1) + 1) % rate.length] : 1000 / (rate === 'adaptive' ? changing(lab.now) : rate));
  while (lab.now < end - 0.001) lab.step(Math.min(end, lab.now + wait()), false);
}, [ms, rate, String(adaptive)]);
const pose = page => page.evaluate(() => Array.from(window.sent.pose));
const count = page => page.evaluate(() => window.sent.count);
const gap = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);

async function film(browser, rate) {
  const { page, context, errors } = await open(browser, site.url, { ...VIEWS.phone, deviceScaleFactor: 1, colorScheme: 'dark', before: watch });
  if (!(await page.evaluate(() => document.documentElement.classList.contains('staged')))) { await context.close(); return null; }
  const moments = {}, keep = async name => { moments[name] = await pose(page); };
  await forward(page, 700, rate); await keep('the opening, half drawn');
  await forward(page, 2300, rate); await keep('at rest');
  // At rest the silk only breathes, so about 30 frames a second are enough on any display.
  let before = await count(page); await forward(page, 1000, rate); const resting = (await count(page)) - before;
  // One pixel first, so every rate is drawing all its frames, and has just drawn one, when the real scroll begins.
  const scroll = y => page.evaluate(y => new Promise(done => { addEventListener('scroll', () => done(), { once: true }); scrollTo(0, y); }), y);
  await scroll(1); await forward(page, 100, rate);
  await scroll(await page.evaluate(() => Math.min(900, Math.max(520, document.querySelector('.stage').clientHeight * 0.88))));
  before = await count(page); await forward(page, 400, rate); const moving = (await count(page)) - before; await keep('on the way to the next screen');
  await forward(page, 1600, rate);
  await page.evaluate(() => document.querySelector('.dial a[href="#ramp"]').click());
  await forward(page, 500, rate); await keep('half way through a jump');
  await forward(page, 1500, rate); await keep('after the jump');
  const { most, blocking } = await page.evaluate(() => ({ most: window.lab.most, blocking: window.lab.blocking }));
  // Pausing, waiting a minute and resuming carries on from the same place.
  await page.evaluate(() => document.querySelector('[data-switch=motion]').click()); await forward(page, 200, rate);
  const still = await pose(page); await page.evaluate(() => { window.lab.now += 60000; document.querySelector('[data-switch=motion]').click(); });
  await forward(page, 8, rate); const resumed = gap(still, await pose(page));
  await context.close();
  return { rate, moments, resting, moving, most, blocking, resumed, errors };
}

let failed = false;
try {
  for (const engine of selected) {
    const browser = await engines[engine]();
    const films = await Promise.all(BEATS.map(rate => film(browser, rate)));
    await browser.close(); await wait(0);
    if (films.some(entry => !entry)) { console.log(`${engine}: draws the plain page here, so there is nothing to time`); report.push({ engine, drawn: false }); continue; }
    const [reference] = films;
    for (const { rate, moments, resting, moving, most, blocking, resumed, errors } of films) {
      const difference = Object.fromEntries(Object.entries(moments).map(([name, points]) => [name, +gap(points, reference.moments[name]).toFixed(2)]));
      const name = Array.isArray(rate) ? `${rate.map(ms => +ms.toFixed(1)).join(', ')} ms` : rate === 'adaptive' ? rate : `${rate} Hz`;
      report.push({ engine, rate: name, difference, resting, moving, most, blocking, resumed: +resumed.toFixed(3) });
      console.log(JSON.stringify(report.at(-1)));
      expect(errors).toEqual([]);
      for (const [moment, pixels] of Object.entries(difference)) expect(pixels, `${engine}, ${name}, ${moment}: pixels away from 60 Hz`).toBeLessThan(/rest|after/.test(moment) ? 1.5 : 6);
      expect(most, 'one animation loop').toBe(1);
      expect(blocking, 'scrolling is never held up by a listener').toEqual([]);
      expect(resting).toBeGreaterThan(24); expect(resting).toBeLessThan(36);
      if (rate > 0) expect(moving, 'every display frame is used while something moves').toBeGreaterThanOrEqual(Math.floor(rate * 0.4) - 1);
      expect(resumed, 'resuming does not jump').toBeLessThan(1);
    }
    console.log(`${engine}: the same motion at every rate and rhythm`);
  }
} catch (error) { failed = true; console.error(error.message); } finally {
  site.stop();
  await mkdir('qa/refresh-rate', { recursive: true });
  await writeFile('qa/refresh-rate/report.json', `${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = failed ? 1 : 0;
}
