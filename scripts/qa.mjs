// Walks the built site in real browsers and checks what a visitor would notice.
//   npm run qa                                  everything, in every browser
//   npm run qa -- https://your-site             the same checks against a live address
//   QA_ONLY=phone,theme npm run qa              only checks whose name contains one of these words
//   TEST_BROWSERS=chromium npm run qa           only one browser
import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { engines, selected, VIEWS, serve, open, begin, run, show, here, staged, scenes, settled, wait } from './lab.mjs';

const supplied = process.argv[2];
const output = resolve('qa', process.env.QA_NAME || 'latest');
const only = (process.env.QA_ONLY || '').split(',').filter(Boolean);
const report = { generatedAt: new Date().toISOString(), checks: [] };
await mkdir(output, { recursive: true });
const site = supplied ? { url: supplied.replace(/\/?$/, '/'), stop() {} } : await serve('dist', process.env.QA_PORT || 4183);
const { url } = site;

const GROUND = { light: 'rgb(233, 235, 236)', dark: 'rgb(15, 19, 28)' };
const attribute = (page, name) => page.evaluate(name => document.documentElement.dataset[name], name);
const ground = page => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const wide = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const canDraw = page => page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
const audit = async page => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map(v => ({ rule: v.id, help: v.help, where: v.nodes.map(n => n.target.join(' ')).slice(0, 5) }));

const middle = async item => { const { x, y, width, height } = await item.boundingBox(); return [x + width / 2, y + height / 2]; };

// How much of the upper half of a screenshot is something other than the page's ground colour. Or, given a hue, how much
// of it is strongly dyed in that.
const painted = (page, image, hue) => page.evaluate(async ([source, hue]) => {
  const picture = new Image();
  picture.src = `data:image/png;base64,${source}`;
  await picture.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 240, height: 240 }), pen = canvas.getContext('2d');
  pen.drawImage(picture, 0, picture.height * 0.1, picture.width, picture.height * 0.4, 0, 0, 240, 240);
  const { data } = pen.getImageData(0, 0, 240, 240), base = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = data.subarray(i, i + 3), most = Math.max(r, g, b), range = most - Math.min(r, g, b);
    const at = 60 * (most === r ? (g - b) / range : most === g ? (b - r) / range + 2 : (r - g) / range + 4);
    if (hue === undefined ? Math.max(...base.map((v, c) => Math.abs(v - data[i + c]))) > 9 : range > 60 && Math.abs(((at - hue + 900) % 360) - 180) < 20) count++;
  }
  return count / (240 * 240);
}, [image.toString('base64'), hue]);

// The words of the current scene: on screen, clear of the header and the timeline, nothing cut off.
const words = page => page.evaluate(() => {
  const root = document.documentElement, scene = document.getElementById(root.dataset.scene), box = scene.getBoundingClientRect(), rect = q => document.querySelector(q).getBoundingClientRect();
  const parts = [...scene.querySelectorAll('.head > *, .notes > *, .ways > *, .facts')].filter(el => el.getBoundingClientRect().width);
  return {
    opacity: getComputedStyle(scene).opacity, arrived: !scene.classList.contains('is-moving'), under: Math.round(box.top - rect('.top').bottom), over: Math.round(rect('.dial').top - box.bottom + parseFloat(getComputedStyle(scene).paddingBottom)),
    cut: parts.filter(el => el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1).map(el => el.textContent.trim().slice(0, 40)),
  };
});

const jobs = {};
for (const [label, options] of Object.entries(VIEWS)) for (const colorScheme of ['light', 'dark']) {
  jobs[`${label} ${colorScheme}`] = async ({ browser, engine }) => {
    const { page, errors, response } = await open(browser, url, { ...options, colorScheme }), notes = { painted: {}, violations: [] };
    expect(response.status()).toBe(200);
    await expect(page.locator('h1')).toHaveText('Ben Shamloufard');
    expect(await staged(page)).toBe(await canDraw(page));
    if (await staged(page)) {
      await run(page, 2600);
      for (const id of await scenes(page)) {
        await show(page, id, id === 'berkeley' ? 4200 : 3200);
        expect(await here(page)).toBe(id);
        expect(await words(page)).toEqual({ opacity: '1', arrived: true, under: expect.any(Number), over: expect.any(Number), cut: [] });
        const { under, over } = await words(page);
        expect(under, `${id}: words clear of the header`).toBeGreaterThanOrEqual(0);
        expect(over, `${id}: words clear of the timeline`).toBeGreaterThanOrEqual(0);
        expect(await wide(page)).toBe(0);
        const astray = await page.evaluate(id => [...document.querySelectorAll(`#${id} :is(.go, .play, .hint)`)].filter(el => { const box = el.getBoundingClientRect(); return box.width && (box.left < 0 || box.right > innerWidth); }).map(el => el.textContent.trim()), id);
        expect(astray, `${id}: what it invites you to do is in sight`).toEqual([]);
        const image = await page.screenshot({ path: resolve(output, `${engine}-${label}-${colorScheme}-${id}.png`) });
        notes.painted[id] = +(await painted(page, image)).toFixed(3);
        expect(notes.painted[id], `${id}: the ribbon is drawn`).toBeGreaterThan(0.01);
        if (engine === 'chromium' && ['desktop', 'phone'].includes(label)) notes.violations.push(...(await audit(page)).map(v => ({ scene: id, ...v })));
      }
    } else await page.screenshot({ path: resolve(output, `${engine}-${label}-${colorScheme}.png`), fullPage: true });
    expect(await ground(page)).toBe(GROUND[colorScheme]);
    expect(notes.violations).toEqual([]);
    expect(errors).toEqual([]);
    return notes;
  };
}

// Follows the system, can be overridden, remembers the override, and goes back to following when it matches again.
jobs.theme = async ({ browser }) => {
  const { page, errors } = await open(browser, url, { ...VIEWS.phone, colorScheme: 'light' });
  await run(page, 400);
  const toggle = page.locator('[data-switch=theme]');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => ground(page)).toBe(GROUND.dark);
  await expect(toggle).toHaveAttribute('aria-label', 'Switch to light theme');
  await toggle.click();
  await expect.poll(() => ground(page)).toBe(GROUND.light);
  await run(page, 500);
  if (await staged(page)) expect(await page.evaluate(() => window.lab.most), 'one animation loop').toBe(1);
  await page.reload();
  expect(await ground(page)).toBe(GROUND.light);
  await begin(page);
  await toggle.click();
  await expect.poll(() => ground(page)).toBe(GROUND.dark);
  expect(await page.evaluate(() => localStorage.getItem('ben-theme'))).toBe(null);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => ground(page)).toBe(GROUND.light);
  // The colours take a second to change. A tap in the meantime still counts, wherever it lands.
  const there = await middle(toggle), motion = await middle(page.locator('[data-switch=motion]'));
  await page.evaluate(() => { window.turns = 0; new MutationObserver(() => window.turns++).observe(document.documentElement, { attributeFilter: ['data-theme'] }); });
  const turns = () => page.evaluate(() => window.turns);
  let taps = 0;
  for (const tap of [at => page.mouse.click(...at), at => page.touchscreen.tap(...at)]) for (const pause of [0, 60, 300, 900]) {
    await tap(there); await wait(pause); await tap(there);
    await expect.poll(turns, `two taps, ${pause} ms apart`).toBe(taps += 2);
    expect(await ground(page), 'there and back').toBe(GROUND.light);
  }
  await page.mouse.click(...there); await wait(300); await page.mouse.click(...motion);
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('is-still')), 'another button works too').toBe(true);
  expect(await ground(page)).toBe(GROUND.dark);
  expect(errors).toEqual([]);
};

// Paused means paused: no frames are asked for at all, not even for a button in mid-flight. The choice is remembered, and
// reduced motion does the same.
jobs.motion = async ({ browser }) => {
  const { page, errors } = await open(browser, url, VIEWS.phone);
  if (!(await staged(page))) return 'plain page: nothing moves';
  const toggle = page.locator('[data-switch=motion]'), pending = () => page.evaluate(() => window.lab.pending);
  const flyer = page.locator('.flyer'), height = () => flyer.evaluate(el => el.getBoundingClientRect().y);
  await run(page, 6000);
  expect(await pending()).toBe(1);
  await show(page, 'thrustify');
  await flyer.click({ force: true });
  await run(page, 250);
  await toggle.click();
  await run(page, 50);
  const paused = await height();
  await run(page, 4000);
  expect(await height()).toBe(paused);
  expect(await pending()).toBe(0);
  await flyer.click({ force: true }); // touched again, it goes on
  await run(page, 4000);
  expect(await height()).not.toBe(paused);
  await run(page, 6000);
  expect(await pending()).toBe(0);
  await show(page, 'ramp', 200);
  expect(await here(page)).toBe('ramp');
  await run(page, 3000);
  expect(await pending()).toBe(0);
  await page.reload();
  await begin(page);
  await expect(toggle).toHaveAttribute('aria-label', 'Play motion');
  await toggle.click();
  await run(page, 6000);
  expect(await pending()).toBe(1);
  await page.evaluate(() => localStorage.clear());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await begin(page);
  await run(page, 6000);
  expect(await pending()).toBe(0);
  await expect(toggle).toHaveAttribute('aria-label', 'Play motion');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(toggle).toHaveAttribute('aria-label', 'Pause motion');
  await run(page, 500);
  expect(await pending()).toBe(1);
  expect(errors).toEqual([]);
};

// The timeline, links, addresses and the keyboard all lead to the same places.
jobs.finding = async ({ browser }) => {
  const { page, errors } = await open(browser, url);
  if (!(await staged(page))) return 'plain page: ordinary links';
  const at = async id => { await settled(page); await run(page, 1800); expect(await here(page)).toBe(id); await expect(page.locator(`.dial a[href="#${id}"]`)).toHaveAttribute('aria-current', 'true'); };
  await run(page, 2600);
  await page.locator('.dial a', { hasText: 'Amazon' }).click();
  await at('amazon');
  expect(new URL(page.url()).hash).toBe('#amazon');
  await page.keyboard.press('ArrowRight');
  await at('berkeley');
  await page.keyboard.press('ArrowLeft');
  await at('amazon');
  await page.evaluate(() => { location.hash = '#bair'; });
  await at('berkeley');
  await page.locator('h1 a').click();
  await at('now');
  await page.locator('.notes .dyed', { hasText: 'Ramp' }).click();
  await at('ramp');
  await page.locator('#contact .ways a').first().focus();
  await at('contact');
  for (const id of ['valkai', 'ramp', 'amazon', 'bair', 'games']) {
    await page.goto('about:blank');
    await page.goto(`${url}#${id}`);
    await begin(page);
    await at(id === 'bair' ? 'berkeley' : id);
  }
  expect(errors).toEqual([]);
};

// On a phone the first screen looks complete, so it says that there is more, in the one place that is still empty.
jobs.invitation = async ({ browser }) => {
  for (const size of ['phone', 'small-phone']) {
    const { page, context, errors } = await open(browser, url, VIEWS[size]);
    if (!(await staged(page))) return 'plain page: scrolls like any other';
    const clear = q => page.locator(q).evaluate(el => +getComputedStyle(el).opacity);
    const faded = q => page.locator(q).evaluate(el => { el.getAnimations().forEach(fade => fade.finish()); return +getComputedStyle(el).opacity; }); // a busy browser is late with its fades
    await expect.poll(() => page.locator('#now').evaluate(el => el.getAnimations().every(one => one.playState === 'finished'))).toBe(true);
    await wait(100); // the words have arrived, but no frame has been drawn yet
    expect(await clear('#now'), 'the opening words stay until the stage takes over').toBe(1);
    await run(page, 2600);
    const { words, links, strip, name, screen } = await page.evaluate(() => {
      const box = node => { const r = document.createRange(); r.selectNodeContents(node); const { left, right, top, bottom } = r.getBoundingClientRect(); return { left, right, top, bottom }; };
      const name = box(document.querySelector('.dial a'));
      return { words: box(document.querySelector('#now .hint')), links: box(document.querySelector('.notes .links')), strip: innerWidth / 2 - 48, name, screen: innerHeight };
    });
    expect(await clear('#now .hint')).toBe(1);
    expect(words.left, 'on the screen').toBeGreaterThan(18);
    expect(words.top, 'under the links').toBeGreaterThan(links.bottom);
    expect(words.right, 'in front of the ribbon, which begins with a slant').toBeLessThan(strip - 4);
    expect(Math.abs(words.bottom - name.bottom), 'on one line with the names').toBeLessThan(1.5);
    expect(words.bottom).toBeLessThan(screen - 10);

    await page.locator('.dial a[href="#contact"]').focus(); // the strip moves to where the words are
    await run(page, 900);
    expect(await faded('#now .hint'), 'it makes room').toBe(0);
    await page.evaluate(() => document.activeElement.blur());
    await run(page, 900);
    expect(await faded('#now .hint'), 'and is back').toBe(1);
    await show(page, 'thrustify');
    await show(page, 'now');
    expect(await faded('#now .hint'), 'whoever has scrolled knows').toBe(0);
    expect(await clear('#now')).toBe(1);
    expect(errors).toEqual([]);
    await context.close();
  }
};

// The timeline travels to the stop you pick, and shows the one that has the focus. Names and ribbon stay together.
jobs.timeline = async ({ browser }) => {
  const { page, errors } = await open(browser, url, VIEWS.phone), half = VIEWS.phone.viewport.width / 2;
  if (!(await staged(page))) return 'plain page: a list of links';
  const stop = id => page.locator(`.dial a[href="#${id}"]`), off = async id => (await middle(stop(id)))[0] - half;
  const dyed = async id => {
    const x = await off(id), { y } = await page.locator('.dial').boundingBox();
    const image = await page.screenshot({ clip: { x: x + half - 2, y: y + 9, width: 4, height: 10 } });
    return page.evaluate(async source => {
      const picture = new Image();
      picture.src = source;
      await picture.decode();
      const pen = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height }).getContext('2d');
      pen.drawImage(picture, 0, 0);
      const { data } = pen.getImageData(0, 0, picture.width, picture.height);
      for (let i = 0; i < data.length; i += 4) if (Math.max(...data.subarray(i, i + 3)) - Math.min(...data.subarray(i, i + 3)) > 60) return true;
      return false;
    }, `data:image/png;base64,${image.toString('base64')}`);
  };
  await run(page, 2600);
  const way = [await off('thrustify')];
  await stop('thrustify').click();
  for (let k = 0; k < 30; k++) { await run(page, 17); way.push(await off('thrustify')); }
  expect(way[0]).toBeCloseTo(96, 0);
  expect(Math.max(...way.slice(1).map((x, k) => Math.abs(x - way[k]))), 'it glides').toBeLessThan(12);
  await run(page, 800);
  expect(Math.abs(await off('thrustify')), 'and arrives').toBeLessThan(1);

  await stop('now').click();
  await run(page, 1500);
  await stop('contact').focus(); // seven stops away
  await settled(page);
  await run(page, 1000);
  expect(Math.abs(await off('contact')), 'what has the focus is in sight').toBeLessThan(half - 20);
  expect([await dyed('games'), await dyed('contact')], 'plain silk above one name, all the threads above the other').toEqual([false, true]);
  await page.keyboard.press('Enter');
  await run(page, 1500);
  expect(await here(page)).toBe('contact');
  expect(Math.abs(await off('contact'))).toBeLessThan(1);
  expect([await dyed('games'), await dyed('contact')]).toEqual([false, true]);

  await stop('now').focus(); // and back, past the point where a browser could scroll to it
  await run(page, 1000);
  expect(Math.abs(await off('now')), 'the first stop, seen from the last').toBeLessThan(half - 20);
  expect(await here(page), 'looking is not going').toBe('contact');
  await stop('contact').focus();
  await run(page, 1000);
  expect(Math.abs(await off('contact'))).toBeLessThan(1);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stop('games').click();
  await run(page, 20);
  expect(Math.abs(await off('games')), 'without motion it is simply there').toBeLessThan(1);
  expect(errors).toEqual([]);
};

// Whatever has the focus is in sight, with the whole ring around it.
jobs.focus = async ({ browser }) => {
  const views = await Promise.all(['phone', 'sideways', 'desktop'].map(async label => {
    const { page, errors } = await open(browser, url, VIEWS[label]), cut = [];
    if (!(await staged(page))) return null;
    await run(page, 2600);
    const items = page.locator('a, button, .facts[tabindex]'), count = await items.count();
    for (let n = 0; n < count; n++) {
      const item = items.nth(n), before = await here(page);
      if (!(await item.evaluate(el => el.offsetWidth))) continue;
      await item.focus();
      await settled(page);
      await run(page, 600);
      if ((await here(page)) !== before) await run(page, 800);
      const where = await item.evaluate(el => {
        const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(el), grow = parseFloat(outlineWidth) + parseFloat(outlineOffset) - 0.6;
        const box = el.getBoundingClientRect(), fits = c => box.left - grow >= c.left && box.right + grow <= c.right && box.top - grow >= c.top && box.bottom + grow <= c.bottom;
        const clips = [{ left: 0, top: 0, right: document.documentElement.clientWidth, bottom: innerHeight }];
        for (let p = el.parentElement; p; p = p.parentElement) if (p !== document.documentElement && getComputedStyle(p).overflowX !== 'visible') clips.push(p.getBoundingClientRect());
        let shown = 1;
        for (let p = el; p; p = p.parentElement) shown *= getComputedStyle(p).opacity;
        return document.activeElement !== el ? 'cannot have the focus' : outlineStyle === 'none' ? 'has no ring' : shown < 0.9 ? 'is not shown' : clips.every(fits) ? '' : 'is cut off';
      });
      if (where) cut.push(`${await item.evaluate(el => el.textContent.trim().replace(/\s+/g, ' ').slice(0, 30) || el.getAttribute('aria-label'))} ${where}`);
    }
    expect(cut, label).toEqual([]);
    expect(errors).toEqual([]);
    return count;
  }));
  if (views.includes(null)) return 'plain page: the browser sees to it';
};

// Turning a phone keeps the visitor on the same screen.
jobs.turning = async ({ browser }) => {
  const { page, errors } = await open(browser, url, VIEWS.phone);
  if (!(await staged(page))) return 'plain page: ordinary scrolling';
  await run(page, 2600);
  await show(page, 'amazon', 1200);
  for (const [width, height] of [[760, 390], [390, 760], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await settled(page);
    await run(page, 600);
    await settled(page);
    await run(page, 1200);
    expect(await here(page)).toBe('amazon');
    expect(await wide(page)).toBe(0);
  }
  expect(errors).toEqual([]);
};

// With motion switched off every screen still shows what it should and nothing else, and what you set off yourself moves.
jobs.still = async ({ browser }) => {
  const { page, errors } = await open(browser, url, { ...VIEWS.phone, reducedMotion: 'reduce' }), notes = {};
  if (!(await staged(page))) return 'plain page: nothing moves';
  const pick = async id => {
    await page.locator(`.dial a[href="#${id}"]`).dispatchEvent('click');
    await settled(page);
    await run(page, 700);
    await page.evaluate(() => { dispatchEvent(new Event('resize')); window.lab.step(window.lab.now + 1); }); // the page has stopped by now, so ask for one frame to look at
  };
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.scene')].filter(scene => +getComputedStyle(scene).opacity).map(scene => scene.id));
  const pending = () => page.evaluate(() => window.lab.pending);
  await run(page, 700);
  await pick('berkeley'); // asks for its picture
  await page.waitForLoadState('networkidle');
  for (const id of ['valkai', 'berkeley', 'now', 'amazon', 'ramp', 'games', 'contact', 'thrustify']) {
    await pick(id);
    await expect.poll(shown).toEqual([id]);
    const image = await page.screenshot(), hue = { valkai: 3, ramp: 58, berkeley: 217 }[id];
    notes[id] = +(await painted(page, image, hue)).toFixed(3);
    expect(notes[id], `${id}: the ribbon is ${hue === undefined ? 'drawn' : 'dyed'}`).toBeGreaterThan(0.1);
  }
  const flyer = page.locator('.flyer'), height = () => flyer.evaluate(el => el.getBoundingClientRect().y), home = await height();
  await flyer.click({ force: true });
  await run(page, 2500);
  expect(await height(), 'without power it falls').toBeGreaterThan(home + 40);
  await flyer.click({ force: true });
  await run(page, 9000);
  expect(Math.abs((await height()) - home), 'with power it comes back').toBeLessThan(2);
  expect(await pending(), 'and everything is still again').toBe(0);
  await pick('games');
  const seen = () => page.evaluate(() => ['.role', '.score'].map(q => +getComputedStyle(document.querySelector(`#games ${q}`)).opacity));
  await expect.poll(seen).toEqual([1, 0]);
  await page.locator('.play').dispatchEvent('click');
  await expect.poll(seen, 'on a phone the score takes the place of the role').toEqual([0, 1]);
  await run(page, 9000);
  await expect(page.locator('.play'), 'the game runs when you ask for it').toHaveText('Play again');
  await run(page, 5000);
  expect(await pending()).toBe(0);
  expect(errors).toEqual([]);
  return notes;
};

// The button is flown by the trained network. Without it, it falls; with it, it comes back.
jobs.pilot = async ({ browser }) => {
  const { page, errors } = await open(browser, url);
  if (!(await staged(page))) return 'plain page: no flight';
  await run(page, 2600);
  await show(page, 'thrustify', 200);
  await wait(500);
  await run(page, 6000);
  const flyer = page.locator('.flyer'), place = () => flyer.evaluate(el => { const box = el.getBoundingClientRect(); return { x: box.x + box.width / 2 - innerWidth / 2, y: box.y + box.height / 2 }; });
  const home = await place();
  expect(Math.abs(home.x), 'the div is centred').toBeLessThan(6);
  const reach = await flyer.evaluate(el => { const a = el.getBoundingClientRect(), b = el.querySelector('svg').getBoundingClientRect(); return [a.left - b.left, a.top - b.top, b.right - a.right, b.bottom - a.bottom].map(Math.round); });
  expect(reach, 'the jets sit around the button').toEqual([24, 24, 24, 24]);
  await flyer.click({ force: true });
  await expect(flyer).toHaveText('Turn on AI');
  await run(page, 3000);
  expect((await place()).y).toBeGreaterThan(home.y + 40);
  await flyer.click({ force: true });
  await expect(flyer).toHaveText('Turn off AI');
  await run(page, 7000);
  const back = await place();
  expect(Math.hypot(back.x - home.x, back.y - home.y), 'it recovers').toBeLessThan(10);
  expect(errors).toEqual([]);
  // If the pilot never arrives there is no button, and nothing asks you to throw it.
  const without = await open(browser, url, { before: () => { const { fetch } = window; window.fetch = address => (/pilot/.test(address) ? Promise.reject(new Error('gone')) : fetch(address)); } });
  await run(without.page, 2600);
  await show(without.page, 'thrustify', 200);
  await expect(without.page.locator('.flyer'), 'no pilot, no button').toBeHidden();
  await expect(without.page.locator('#thrustify .hint')).toHaveClass(/is-done/);
  expect(without.errors).toEqual([]);
  return { home, back };
};

jobs.game = async ({ browser }) => {
  const { page, errors } = await open(browser, url), play = page.locator('.play'), framed = button => button.evaluate(el => el.matches(':focus-visible'));
  if (!(await staged(page))) return 'plain page: no game';
  const start = async page => { await run(page, 2600); await show(page, 'games', 600); };
  const lose = async () => { await page.evaluate(() => { const { lab } = window, until = lab.now + 9000, button = document.querySelector('.play'); while (button.textContent !== 'Play again' && lab.now < until) lab.step(lab.now + 16, false); }); await expect(play).toHaveText('Play again'); };
  const key = async (name, ms = 1000) => { await page.keyboard.down(name); await settled(page); await run(page, ms); return here(page); }, swipes = () => page.locator('.surface').evaluate(el => getComputedStyle(el).touchAction);
  await start(page);
  await play.click();
  await expect(play).toHaveText('Stop');
  await run(page, 300);
  for (const name of ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowRight']) { await page.keyboard.press(name); await run(page, 260); }
  expect(await here(page), 'arrow keys steer instead of changing screens').toBe('games');
  expect(await framed(play), 'started with the mouse: no focus frame while the arrow keys steer').toBe(false);

  await lose(); // most games end in the middle of a turn
  expect(await swipes(), 'swipes still belong to the game').toBe('none');
  expect(await key('ArrowRight'), 'a key that comes too late does not change the screen').toBe('games');
  expect(await key('ArrowRight'), 'nor does one that is still held down').toBe('games');
  expect(await swipes(), 'and a moment later they scroll again').toBe('pan-y pinch-zoom');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(play, 'the hands are still on the keyboard').toHaveText('Stop');
  await run(page, 300);
  await lose();
  await run(page, 1000);
  expect(await key('ArrowRight', 1800), 'then the arrow keys change screens again').toBe('contact');
  expect(errors).toEqual([]);

  const keys = await open(browser, url), button = keys.page.locator('.play'); // someone who never touches a mouse
  await start(keys.page);
  await button.focus();
  await keys.page.keyboard.press('Enter');
  await expect(button).toHaveText('Stop');
  await run(keys.page, 300);
  await keys.page.keyboard.press('ArrowDown');
  expect(await framed(button), 'started from the keyboard: the focus stays in sight').toBe(true);
  await keys.page.keyboard.press('Escape');
  await expect(button).toHaveText('Play this one');
  await keys.page.keyboard.press('ArrowLeft');
  await settled(keys.page);
  await run(keys.page, 1800);
  expect(await here(keys.page)).toBe('berkeley');
  expect(keys.errors).toEqual([]);

  const phone = await open(browser, url, VIEWS.phone), words = () => phone.page.locator('#games .arcade').textContent();
  await start(phone.page);
  const before = await words();
  await phone.page.locator('.play').click();
  await run(phone.page, 600);
  expect(await words()).not.toBe(before);
  await phone.page.setViewportSize({ width: 760, height: 390 }); // a new board
  await settled(phone.page);
  await run(phone.page, 1500);
  expect(await words(), 'turning the phone ends the game, and says so').toBe(before);
  expect(phone.errors).toEqual([]);
};

// The rules of the game, played through by its own pathfinder: pieces count, the ribbon grows, and it never crosses itself.
jobs['game rules'] = async () => {
  const { Snake } = await import('../public/app/snake.js');
  let seed = 7;
  const snake = new Snake(18, 9, () => (seed = (seed * 16807) % 2147483647) / 2147483647), eaten = [];
  snake.reset(true);
  snake.oneat = n => eaten.push(n);
  for (let n = 0; n < 900 && !snake.over; n++) {
    snake.steer(...snake.think());
    snake.update(1 / 6.4);
    expect(new Set(snake.path.map(String)).size).toBe(snake.path.length);
    snake.line().slice(1).forEach(([x, y], i) => { const [a, b] = snake.line()[i]; expect(Math.abs(x - a) + Math.abs(y - b)).toBeLessThan(1.001); });
  }
  expect(eaten.length).toBeGreaterThan(8);
  expect(eaten).toEqual(eaten.map((_, i) => i + 1));
  return { eaten: eaten.length, length: snake.path.length };
};

// Waves sent along the silk die away on every display: steady ones, ones that round their frames to whole milliseconds, and
// ones that miss a frame now and then. Stepped by an uneven beat, a string can gain energy instead.
jobs.ripples = async () => {
  const { Ripple } = await import('../public/app/ripple.js'), left = {};
  for (const beat of [[1000 / 60], [16, 17, 17], [16, 17], [1000 / 120], [8, 8, 9], [8, 9], [4, 4, 5], [7, 7, 7, 6], [1000 / 60, 1000 / 30], [50]]) {
    const ripple = new Ripple(400), size = () => ripple.at.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
    let time = 0, most = 0;
    for (let n = 0; time < 6000; n++) {
      if (n % 40 === 0 && time < 2000) for (let k = 0; k < 400; k++) ripple.sway[k * 2 + 1] += 900 * Math.exp(-(((k - 90 - n) / 12) ** 2)) * (n % 80 ? -1 : 1);
      ripple.update(beat[n % beat.length] / 1000, time < 300 && { k: 200, by: [60, -80] });
      time += beat[n % beat.length];
      most = Math.max(most, size());
    }
    expect(most, `${beat} ms: a wave you can see`).toBeGreaterThan(20);
    expect(most, `${beat} ms: and no more than that`).toBeLessThan(140);
    expect((left[beat.map(ms => +ms.toFixed(1))] = +size().toFixed(4)), `${beat} ms: gone a few seconds later`).toBeLessThan(0.5);
  }
  return { left };
};

// Dragging, by hand or with two fingers on a trackpad, works the ribbon. Dragging the timeline moves through the story.
jobs.hands = async ({ browser }) => {
  // Hands can be quicker than the page: a moving mouse, a press and a key before there is a ribbon to hold.
  const eager = () => addEventListener('load', () => {
    const at = { bubbles: true, isPrimary: true, pointerType: 'mouse', clientX: 500, clientY: 300 };
    document.querySelector('.stage').dispatchEvent(new PointerEvent('pointermove', at));
    document.querySelector('.surface').dispatchEvent(new PointerEvent('pointerdown', at));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  });
  const { page, errors } = await open(browser, url, { before: eager });
  if (!(await staged(page))) return 'plain page: nothing to hold';
  const drag = async (from, to) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8); await run(page, 16); }
    await page.mouse.up();
  };
  const done = id => expect(page.locator(`#${id} .hint`)).toHaveClass(/is-done/);
  await run(page, 2600);
  for (const id of ['valkai', 'amazon']) {
    await show(page, id, 1500);
    const top = await page.evaluate(() => scrollY);
    await drag([900, 280], [700, 290]);
    await done(id);
    expect(await page.evaluate(() => scrollY)).toBe(top);
  }
  await show(page, 'ramp', 1500);
  await page.mouse.move(700, 280);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(30, 0); await run(page, 16); }
  await expect.poll(() => page.locator('#ramp .hint').getAttribute('class')).toMatch(/is-done/);
  const rail = await page.locator('.dial').boundingBox(), y = rail.y + rail.height / 2;
  await show(page, 'now', 900);
  await drag([rail.x + 60, y], [rail.x + rail.width * 0.66, y]);
  await run(page, 1500);
  expect(['amazon', 'berkeley']).toContain(await here(page));
  expect(errors).toEqual([]);
};

// A device that cannot keep up gets fewer pixels within a second or two. One that manages 30 frames a second keeps them all.
// Browsers never call such a device idle, and it must get everything that waits for a quiet moment all the same.
jobs['slow device'] = async ({ browser }) => {
  const before = () => { window.requestIdleCallback = (run, { timeout } = {}) => timeout && setTimeout(run, timeout); };
  const { page, errors } = await open(browser, url, { ...VIEWS.phone, before }), pixels = () => page.evaluate(() => document.querySelector('.silk').width);
  if (!(await staged(page))) return 'plain page: nothing to draw';
  const all = await pixels(), visit = async (id, ms, hz) => { await page.locator(`.dial a[href="#${id}"]`).dispatchEvent('click'); await run(page, ms, hz); };
  await run(page, 3000, 30);
  await visit('ramp', 2000, 30);
  expect(await pixels(), 'at 30 frames a second').toBe(all);
  await visit('valkai', 1600, 10);
  const fewer = await pixels();
  expect(fewer, 'at 10 frames a second').toBeLessThan(all);
  for (const id of ['contact', 'now', 'contact', 'now']) await visit(id, 2000, 5);
  const least = await pixels();
  expect(least, 'at 5 frames a second').toBeLessThan(fewer);
  await visit('ramp', 2000, 5);
  expect(await pixels(), 'there is a limit').toBe(least);
  expect(await painted(page, await page.screenshot()), 'the ribbon is still drawn').toBeGreaterThan(0.02);
  const arrived = () => page.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => /flight|pilot/.test(name)).length);
  await expect.poll(arrived, 'the button has its pilot').toBe(2);
  expect(errors).toEqual([]);
  return { all, fewer, least };
};

// If the browser takes the graphics away the ribbon comes back with them. If they never come back, the plain page does.
jobs.recovery = async ({ browser }) => {
  const { page, errors } = await open(browser, url);
  if (!(await staged(page))) return 'plain page: nothing to lose';
  await run(page, 2600);
  const lose = () => page.evaluate(() => { window.lost ||= document.querySelector('.silk').getContext('webgl2').getExtension('WEBGL_lose_context'); window.lost.loseContext(); });
  await lose();
  await wait(100);
  await run(page, 200);
  await page.evaluate(() => window.lost.restoreContext());
  await wait(200);
  await run(page, 600);
  expect(await staged(page)).toBe(true);
  expect(await painted(page, await page.screenshot()), 'the ribbon is drawn again').toBeGreaterThan(0.02);
  await lose();
  await expect.poll(() => staged(page), { timeout: 9000 }).toBe(false);
  await whole(page);
  expect(errors.filter(line => !/context/i.test(line))).toEqual([]);
};

// Pictures are heavy, so they are fetched only when their screen is near, and the handles in the copy change them.
jobs.pictures = async ({ browser }) => {
  const fetched = [], { page, errors } = await open(browser, url);
  if (!(await staged(page))) return 'plain page: ordinary images';
  page.on('request', request => /bair/.test(request.url()) && fetched.push(request.url()));
  await run(page, 1500);
  expect(fetched).toEqual([]);
  await show(page, 'berkeley', 2500);
  const [first, second] = [0, 1].map(n => page.locator('#berkeley button.dyed').nth(n));
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  expect(fetched.length).toBe(2);
  expect(errors).toEqual([]);
};

// Everything is still there, and readable, without the stage.
const whole = async page => {
  const text = await page.evaluate(() => [...document.querySelectorAll('.scene')].map(scene => { const box = scene.getBoundingClientRect(); return [scene.id, getComputedStyle(scene).opacity, box.height > 60, scene.innerText.trim().length > 40].join(' '); }));
  expect(text).toHaveLength(8);
  for (const line of text) expect(line).toMatch(/ 1 true true$/);
};
jobs['plain without scripts'] = async ({ browser, engine }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'dark', viewport: VIEWS.phone.viewport }), page = await context.newPage();
  await page.goto(url);
  for (const id of ['now', 'thrustify', 'valkai', 'ramp', 'amazon', 'berkeley', 'games', 'contact']) await expect(page.locator(`#${id}`)).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', GROUND.dark);
  await expect(page.locator('.switches')).toBeHidden();
  await page.screenshot({ path: resolve(output, `${engine}-plain-no-scripts.png`) });
};
jobs['plain without WebGL'] = async ({ browser, engine }) => {
  const context = await browser.newContext({ viewport: VIEWS.desktop.viewport }), page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type === 'webgl2' ? null : get.call(this, type, ...rest); }; });
  await page.goto(url, { waitUntil: 'load' });
  await expect.poll(() => staged(page)).toBe(false);
  await whole(page);
  expect(await wide(page)).toBe(0);
  await page.locator('[data-switch=theme]').click();
  await expect.poll(() => ground(page)).toBe(GROUND.dark);
  if (engine === 'chromium') expect(await audit(page)).toEqual([]);
  await page.screenshot({ path: resolve(output, `${engine}-plain-no-webgl.png`), fullPage: true });
  expect(errors).toEqual([]);
};
jobs['plain with large text'] = async ({ browser, engine }) => {
  for (const viewport of [VIEWS.phone.viewport, VIEWS.desktop.viewport]) {
    const { page, errors } = await open(browser, url, { viewport });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.evaluate(() => dispatchEvent(new Event('resize')));
    await run(page, 400);
    expect(await staged(page)).toBe(false);
    await whole(page);
    expect(await wide(page)).toBe(0);
    if (engine === 'chromium') expect(await audit(page)).toEqual([]);
    expect(errors).toEqual([]);
  }
};
jobs['plain in high contrast and print'] = async ({ browser, engine }) => {
  if (engine === 'chromium') {
    const { page } = await open(browser, url, { forcedColors: 'active' });
    expect(await staged(page)).toBe(false);
    await whole(page);
    await page.screenshot({ path: resolve(output, `${engine}-plain-high-contrast.png`) });
  }
  const { page } = await open(browser, url), was = await staged(page);
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  expect(await staged(page)).toBe(false);
  await whole(page);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  expect(await staged(page)).toBe(was);
};

jobs.addresses = async ({ browser }) => {
  const { page, context } = await open(browser, url), get = path => context.request.get(new URL(path, url).href);
  const pdf = await get('/resume.pdf');
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF');
  expect((await get('/thrustify/')).status()).toBe(200);
  for (const path of ['/ben-preview-v1.png', '/ben-preview-v2.png', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/favicon.svg', '/favicon-96.png', '/site.webmanifest', '/robots.txt', ...['preview-v1.jpg', 'preview-v1.mp4', 'source.zip'].map(name => `/thrustify/${name}`)]) expect((await get(path)).status(), path).toBe(200);
  for (const [name, href] of [['GitHub', 'https://github.com/bshamloufard'], ['LinkedIn', 'https://www.linkedin.com/in/benshamloufard/'], ['Email', 'mailto:bshamloufard@berkeley.edu'], ['Résumé', '/resume.pdf']]) expect(await page.locator('.top .links a', { hasText: name }).getAttribute('href')).toBe(href);
  const bytes = await page.evaluate(() => performance.getEntriesByType('resource').filter(e => e.startTime < 1e3).map(e => e.name.split('/').pop()));
  return { loaded: bytes };
};

let failed = 0;
try {
  for (const engine of selected) {
    const browser = await engines[engine](), queue = Object.entries(jobs).filter(([name]) => !only.length || only.some(word => name.includes(word)));
    const work = async () => {
      for (let next; (next = queue.shift()); ) {
        const [name, job] = next, started = Date.now(), entry = { engine, check: name };
        try { entry.notes = await job({ browser, engine }); entry.passed = true; } catch (error) { entry.passed = false; entry.error = error.message; failed++; }
        entry.seconds = +((Date.now() - started) / 1000).toFixed(1);
        report.checks.push(entry);
        console.log(`${entry.passed ? 'passed' : 'FAILED'}  ${engine}  ${name}  ${entry.seconds}s${entry.passed ? '' : `\n${entry.error}`}`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, Math.max(2, cpus().length)) }, work));
    await browser.close();
  }
} finally {
  site.stop();
  report.passed = !failed;
  await writeFile(resolve(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`${failed ? `${failed} failed. ` : 'All passed. '}Screenshots and report: ${output}`);
  process.exitCode = failed ? 1 : 0;
}
