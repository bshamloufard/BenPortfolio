// Measures the built site on the real clock: what it downloads, what blocks it, and what each second of motion costs.
// A repeatable profile for comparing one change with another, not a measurement of a phone or of a battery.
//   PERF_SECONDS=3   how long to watch each state        PERF_REPEATS=2   how often to repeat it
//   PERF_HEADED=1    in a visible window, which uses the graphics card and the display's real refresh rate
//   PERF_NAME=…      the folder in qa/ for the report
import { mkdir, writeFile } from 'node:fs/promises';
import { engines, open, run as play, serve, wait } from './lab.mjs';

const directory = process.argv[2] || 'dist', headed = process.env.PERF_HEADED === '1';
const seconds = Number(process.env.PERF_SECONDS || 3), repeats = Number(process.env.PERF_REPEATS || 2);
const output = `qa/${process.env.PERF_NAME || 'performance'}`;
const site = await serve(directory, process.env.QA_PORT || 4185);
const report = { directory, seconds, repeats, headed, renderer: '', results: [] };
const DEVICES = [
  ['laptop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: headed ? undefined : 2 }, 1],
  ['phone, processor slowed 4×', { viewport: { width: 390, height: 760 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }, 4],
];
// What the visitor is doing while we watch. Each returns a function that stops it.
const STATES = {
  'opening screen, at rest': async () => {},
  'button in flight': page => page.evaluate(() => document.querySelector('.dial a[href="#thrustify"]').click()),
  'scrolling through everything': page => page.evaluate(seconds => {
    const from = performance.now(), end = document.documentElement.scrollHeight - innerHeight;
    scrollTo(0, 0);
    const move = now => { const t = (now - from) / (seconds * 1000); scrollTo(0, end * (t < 0.5 ? 2 * t : Math.max(0, 2 - 2 * t))); if (t < 1.2) requestAnimationFrame(move); };
    requestAnimationFrame(move);
  }, seconds),
  'motion paused': page => page.evaluate(() => { scrollTo(0, 0); document.querySelector('[data-switch=motion]').click(); }),
};
const watch = () => {
  const lab = (window.lab = { long: [], shift: 0, lcp: 0, drawn: 0 });
  const observe = (type, use) => new PerformanceObserver(list => list.getEntries().forEach(use)).observe({ type, buffered: true });
  observe('longtask', e => lab.long.push(Math.round(e.duration)));
  observe('layout-shift', e => { if (!e.hadRecentInput) lab.shift += e.value; });
  observe('largest-contentful-paint', e => { lab.lcp = Math.round(e.startTime); });
  // The shape of the big ribbon is sent to the graphics card once for every frame that is drawn.
  const { prototype } = window.WebGL2RenderingContext || {}, send = prototype?.texSubImage2D;
  if (send) prototype.texSubImage2D = function (...args) { if (args[7] === this.FLOAT && args[4] > 300) lab.drawn++; return send.apply(this, args); };
};

let browser, failed;
try {
  // Use the graphics card if there is one, and draw in software if not.
  for (const args of [[], undefined]) {
    browser = await engines.chromium({ headless: !headed, ...(args && { args }) });
    const page = await browser.newPage();
    report.renderer = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      return gl && gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    });
    await page.close();
    if (report.renderer) break;
    await browser.close();
  }
  console.log(`Drawn by: ${report.renderer}`);
  const visit = async (options, slower) => {
    const context = await browser.newContext({ colorScheme: 'dark', ...options }), page = await context.newPage(), cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower });
    await cdp.send('Performance.enable');
    await page.addInitScript(watch);
    await page.goto(site.url, { waitUntil: 'load' });
    return { context, page, cdp };
  };
  // When the words appear depends on what the browser gets to first, so open the page a few times and take the middle.
  for (const [device, options, slower] of DEVICES) {
    const openings = [];
    for (let n = 0; n < 9; n++) {
      const { context, page } = await visit(options, slower);
      await wait(1200);
      openings.push(await page.evaluate(() => window.lab.lcp));
      await context.close();
    }
    openings.sort((a, b) => a - b);
    report.results.push({ device, largestTextPaintedMs: openings[4], openings });
    console.log(`${device}: largest text painted after ${openings[4]} ms, the middle of ${openings.join(', ')}`);
  }
  // A computer without a graphics card draws too few frames for the browser to optimise the script. So also time the
  // script alone: every frame of ten seconds of motion on the virtual clock, warmed up and without drawing.
  for (const [device, options, slower] of DEVICES) {
    const { page, context } = await open(browser, site.url, { colorScheme: 'dark', ...options });
    await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slower });
    await play(page, 8000);
    const scriptAloneMs = await page.evaluate(async () => {
      const { lab } = window, clock = () => new Event('time').timeStamp, end = document.documentElement.scrollHeight - innerHeight;
      const time = () => { const start = clock(); lab.step(lab.now + 1000 / 60, false); return clock() - start; };
      const through = async () => {
        const times = [];
        for (let k = 1; k <= 300; k++) {
          await new Promise(done => { addEventListener('scroll', done, { once: true }); setTimeout(done, 60); scrollTo(0, end * (k < 150 ? k / 150 : 2 - k / 150)); });
          times.push(time());
        }
        return times;
      };
      const sum = times => { times.sort((a, b) => a - b); return { average: +(times.reduce((a, b) => a + b) / times.length).toFixed(2), slowest: +times[Math.floor(times.length * 0.95)].toFixed(2) }; };
      const rest = Array.from({ length: 300 }, time);
      await through();
      return { rest: sum(rest), scrolling: sum(await through()) };
    });
    report.results.push({ device, scriptAloneMs });
    console.log(`${device}: script alone, for each frame`, JSON.stringify(scriptAloneMs));
    await context.close();
  }
  for (const [device, options, slower] of DEVICES) for (let run = 1; run <= repeats; run++) {
    const { context, page, cdp } = await visit(options, slower);
    await wait(3200); // the opening: the ribbon draws itself in, then the pictures arrive when nothing else is waiting
    const load = await page.evaluate(() => {
      const files = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
      return { files: files.length, kilobytes: Math.round(files.reduce((sum, e) => sum + e.encodedBodySize, 0) / 1024), layoutShift: +window.lab.shift.toFixed(4), longTasksMs: [...window.lab.long] };
    });
    report.results.push({ device, run, load });
    console.log(device, run, JSON.stringify(load));
    const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    for (const [state, start] of Object.entries(STATES)) {
      if (state === 'button in flight') await page.waitForFunction(() => performance.getEntriesByType('resource').some(({ name }) => /pilot/.test(name)), null, { polling: 100 });
      await start(page); await wait(state === 'button in flight' || state === 'motion paused' ? 1400 : 200);
      await page.evaluate(() => {
        const lab = window.lab; lab.gaps = []; lab.drawn = 0; lab.last = 0; lab.watching = true;
        const tick = now => { if (lab.last) lab.gaps.push(now - lab.last); lab.last = now; if (lab.watching) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      });
      const before = await metrics(); await wait(seconds * 1000); const after = await metrics();
      const frames = await page.evaluate(() => {
        window.lab.watching = false;
        const gaps = window.lab.gaps.sort((a, b) => a - b), at = share => +(gaps[Math.floor(gaps.length * share)] ?? 0).toFixed(1);
        return { ribbonFramesPerSecond: window.lab.drawn, middleGapMs: at(0.5), worstGapMs: at(0.95) };
      });
      const time = after.Timestamp - before.Timestamp, each = key => +((1000 * (after[key] - before[key])) / time).toFixed(1);
      const drawn = frames.ribbonFramesPerSecond;
      frames.ribbonFramesPerSecond = +(drawn / time).toFixed(1);
      const result = { device, run, state, scriptMsPerFrame: drawn ? +((1000 * (after.ScriptDuration - before.ScriptDuration)) / drawn).toFixed(2) : 0, scriptMsPerSecond: each('ScriptDuration'), layoutMsPerSecond: +(each('LayoutDuration') + each('RecalcStyleDuration')).toFixed(1), allMainThreadMsPerSecond: each('TaskDuration'), ...frames };
      report.results.push(result);
      console.log(`  ${state}`, JSON.stringify(Object.fromEntries(Object.entries(result).slice(3))));
    }
    const whole = await page.evaluate(() => Math.round(performance.getEntriesByType('resource').reduce((sum, e) => sum + e.encodedBodySize, performance.getEntriesByType('navigation')[0].encodedBodySize) / 1024));
    report.results.push({ device, run, wholeVisitKilobytes: whole });
    console.log(`  downloaded after seeing everything: ${whole} KB`);
    await context.close();
  }
} catch (error) { failed = true; console.error(error); } finally {
  await browser?.close();
  site.stop();
  await mkdir(output, { recursive: true });
  await writeFile(`${output}/report.json`, `${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = failed ? 1 : 0;
}
