// Shared by the checks: a local server, and a page whose clock moves only when it is told to.
import { chromium, firefox, webkit } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const software = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']; // draw without a graphics card
export const engines = {
  chromium: options => chromium.launch({ args: software, ...options }),
  firefox: options => firefox.launch({ firefoxUserPrefs: { 'webgl.force-enabled': true }, ...options }),
  webkit: options => webkit.launch(options),
};
export const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  tablet: { viewport: { width: 820, height: 1106 }, hasTouch: true },
  phone: { viewport: { width: 390, height: 760 }, hasTouch: true, deviceScaleFactor: 2 },
  'small-phone': { viewport: { width: 320, height: 568 }, hasTouch: true, deviceScaleFactor: 2 },
  sideways: { viewport: { width: 844, height: 340 }, hasTouch: true, deviceScaleFactor: 2 },
};
export const selected = (process.env.TEST_BROWSERS || 'chromium,firefox,webkit').split(',');

export async function serve(directory, port) {
  const server = spawn(process.execPath, [fileURLToPath(new URL('serve.mjs', import.meta.url)), directory], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, fail) => {
    server.stdout.once('data', ok);
    server.once('error', fail);
    server.once('exit', code => fail(new Error(`Server exited: ${code}`)));
  });
  return { url: `http://127.0.0.1:${port}/`, stop: () => server.kill() };
}

// Runs before the page's own scripts. Frames are handed out back to back on a virtual clock, and only the last one of a
// run is drawn, so every check sees exactly the same animation and none of them depends on how fast this machine draws.
function clock() {
  const queue = new Map(), lab = (window.lab = { now: 1, frames: 0, most: 0, blocking: [] }), frame = window.requestAnimationFrame.bind(window);
  let id = 0, drawn = true;
  performance.now = () => lab.now;
  window.requestAnimationFrame = callback => {
    queue.set(++id, callback);
    lab.most = Math.max(lab.most, queue.size);
    return id;
  };
  window.cancelAnimationFrame = key => queue.delete(key);
  window.requestIdleCallback = callback => setTimeout(callback, 1);
  // Now and then a browser reports a mouse in the corner where there is none, and the light on the silk would follow it.
  addEventListener('pointermove', event => { if (event.isTrusted && !event.clientX && !event.clientY) event.stopImmediatePropagation(); }, true);
  const { prototype } = window.WebGL2RenderingContext || {};
  for (const name of prototype ? ['drawElements', 'drawArrays'] : []) {
    const draw = prototype[name];
    prototype[name] = function (...args) {
      if (drawn) draw.apply(this, args);
    };
  }
  Object.defineProperty(lab, 'pending', { get: () => queue.size });
  lab.settled = () => new Promise(done => {
    frame(() => frame(() => frame(() => done())));
    setTimeout(done, 3000);
  });
  lab.step = (time, draws = true) => {
    lab.now = time;
    drawn = draws;
    const ready = [...queue.values()];
    queue.clear();
    for (const callback of ready) {
      callback(time);
      lab.frames++;
    }
    drawn = true;
  };
  lab.run = (ms, hz = 60) => {
    const end = lab.now + ms, gap = 1000 / hz;
    while (lab.now < end - 0.001) lab.step(Math.min(end, lab.now + gap), end - lab.now < gap * 3);
  };
  const listen = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (['wheel', 'touchstart', 'touchmove'].includes(type) && !options?.passive && /\/(static|app)\//.test(new Error().stack)) lab.blocking.push(type);
    return listen.call(this, type, listener, options);
  };
}

const wait = ms => new Promise(done => setTimeout(done, ms));
// Sizes, fonts and scrolling are reported in real time: soon, or most of a second later when the computer is busy. Three of
// the browser's own frames later, everything that has happened so far has been reported.
export const settled = page => page.evaluate(() => window.lab?.settled());
// The page shows its words for two frames before it starts anything else.
export async function begin(page) {
  await page.evaluate(() => { for (let n = 0; n < 2; n++) window.lab?.step(window.lab.now, false); });
  await page.evaluate(() => document.fonts?.ready.then(() => {}));
  await wait(150);
  await settled(page);
}
// Opens the page on the virtual clock, collecting anything that goes wrong.
export async function open(browser, url, { path = '', still = true, before, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', ...options });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => message.type() === 'error' && errors.push(message.text()));
  page.on('requestfailed', request => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
  page.on('response', response => response.status() >= 400 && errors.push(`${response.status()}: ${response.url()}`));
  if (still) await page.addInitScript(clock);
  if (before) await page.addInitScript(before);
  const response = await page.goto(url + path, { waitUntil: 'load' });
  await begin(page);
  return { page, context, errors, response };
}
export const run = (page, ms, hz) => page.evaluate(([ms, hz]) => window.lab.run(ms, hz), [ms, hz]);
export const staged = page => page.evaluate(() => document.documentElement.classList.contains('staged'));
export const here = page => page.evaluate(() => document.documentElement.dataset.scene);
export const scenes = page => page.evaluate(() => [...document.querySelectorAll('.scene')].map(scene => scene.id));
// Scrolls to a scene the way a visitor would, and waits for the browser to report it.
export async function show(page, id, ms = 3200) {
  await page.evaluate(id => new Promise(done => {
    const step = Math.min(900, Math.max(520, document.querySelector('.stage').clientHeight * 0.88)), top = [...document.querySelectorAll('.scene')].findIndex(scene => scene.id === id) * step, from = scrollY;
    scrollTo(0, top);
    if (Math.abs(scrollY - from) < 1) return done();
    addEventListener('scroll', () => done(), { once: true });
    setTimeout(done, 5000);
  }), id);
  await run(page, 900);
  await settled(page);
  await run(page, ms);
}
export { wait };
