// Turns public/ into dist/: one bundled script, the styles and theme preference inlined so the first paint needs no
// extra request, and every asset renamed after its contents so it can be cached for good.
import { cp, mkdir, rm, readFile, stat, writeFile } from 'node:fs/promises';
import { resolve, basename, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { build, transform } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const source = path => resolve(root, `public${path}`);
const output = path => resolve(root, `dist${path}`);
const target = ['chrome110', 'firefox115', 'safari16'];
const read = async path => (await readFile(source(path), 'utf8')).replace(/\r\n?/g, '\n');

// Local files a page or stylesheet asks for.
const inPage = html => [...html.matchAll(/(?:src|href|content|poster|data-flight|data-pilot)="(?:https:\/\/b3n\.ai)?(\/[^"#?]*)"/g)].map(match => match[1]);
const inStyles = css => [...css.matchAll(/url\(['"]?(\/[^'")]+)['"]?\)/g)].map(match => match[1]);
async function check(paths, place) {
  for (const path of new Set(paths)) {
    await stat(place(path)).catch(() => {
      throw new Error(`${path} is referenced but does not exist.`);
    });
  }
}

let html = await read('/index.html');
let css = await read('/styles.css');
const manifest = JSON.parse(await read('/site.webmanifest'));
await check([...inPage(html), ...inStyles(css), ...manifest.icons.map(icon => icon.src)], source);
// Every stop on the timeline needs its section, and the other way round.
const stops = [...html.slice(html.indexOf('class="dial"'), html.indexOf('</nav>')).matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
const scenes = [...html.matchAll(/<section class="scene[^"]*" id="([^"]+)"/g)].map(match => match[1]);
if (stops.join() !== scenes.join()) throw new Error(`The timeline lists ${stops.join(', ')} but the sections are ${scenes.join(', ')}. Give both the same ids in the same order.`);

await rm(output(''), { recursive: true, force: true });
await cp(source(''), output(''), { recursive: true });
await mkdir(output('/static'), { recursive: true });
async function emit(name, contents) {
  const hash = createHash('sha256').update(contents).digest('hex').slice(0, 16);
  const extension = extname(name);
  const path = `/static/${basename(name, extension)}.${hash}${extension}`;
  await writeFile(output(path), contents);
  return path;
}

for (const path of new Set([...inPage(html), ...inStyles(css)].filter(path => path.startsWith('/assets/')))) {
  const hashed = await emit(basename(path), await readFile(source(path)));
  html = html.replaceAll(`"${path}"`, `"${hashed}"`);
  css = css.replaceAll(path, hashed);
}
const minify = async (code, loader) => (await transform(code, { loader, minify: true, target, legalComments: 'none' })).code.trim();
const bundle = await build({ entryPoints: [source('/app/main.js')], bundle: true, minify: true, format: 'esm', target, legalComments: 'none', write: false });
const app = await emit('app.js', bundle.outputFiles[0].contents);
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error(`index.html no longer contains ${from}`);
  html = html.replace(from, () => to);
};
swap('<script src="/theme.js"></script>', `<script>${await minify(await read('/theme.js'), 'js')}</script>`);
swap('<link rel="stylesheet" href="/styles.css">', `<style>${await minify(css, 'css')}</style>`);
swap('src="/app/main.js"', `src="${app}"`);
await writeFile(output('/index.html'), html);

// The sources of what was just bundled are not needed by visitors. Everything else keeps its public address.
for (const path of ['/app', '/styles.css', '/theme.js']) await rm(output(path), { recursive: true });
await check([...inPage(html), ...inStyles(html)], output);
const size = async path => `${(gzipSync(await readFile(output(path))).length / 1024).toFixed(1)} KB`;
console.log(`Built ${scenes.length} scenes. Compressed: page ${await size('/index.html')}, script ${await size(app)}.`);
