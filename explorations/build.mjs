// Turns each exploration into one self-contained page: node explorations/build.mjs [name ...]
// Output goes to explorations/out (ignored by git). Nothing here is part of the live site.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const wanted = process.argv.slice(2);
const names = (await readdir(here, { withFileTypes: true }))
  .filter((d) => d.isDirectory() && !['kit', 'fonts', 'out', 'media'].includes(d.name))
  .map((d) => d.name)
  .filter((n) => !wanted.length || wanted.includes(n));

// Day or night is settled before the first paint, so a phone that is already dark never sees a white page
const first = `{const r=document.documentElement;r.dataset.look=new URLSearchParams(location.search).get('look')||r.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}`;

for (const name of names) {
  const dir = join(here, name);
  let html = await readFile(join(dir, 'index.html'), 'utf8');
  let css = await readFile(join(dir, 'style.css'), 'utf8');
  for (const m of new Set(css.match(/url\(([^)]+\.woff2)\)/g) || [])) {
    const file = m.slice(4, -1);
    const data = await readFile(join(dir, file));
    css = css.replaceAll(m, `url(data:font/woff2;base64,${data.toString('base64')})`);
  }
  const js = await build({
    entryPoints: [join(dir, 'main.js')],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020', 'safari15'],
    charset: 'utf8',
    loader: { '.glsl': 'text', '.png': 'dataurl', '.webp': 'dataurl' },
  });
  html = html
    .replace('<!-- css -->', () => `<script>${first}</script>\n<style>\n${css}\n</style>`)
    .replace('<!-- js -->', () => `<script>\n${js.outputFiles[0].text.replaceAll('</script', '<\\/script')}\n</script>`);
  await mkdir(join(here, 'out', name), { recursive: true });
  await writeFile(join(here, 'out', name, 'index.html'), html);
  console.log(name, (html.length / 1024).toFixed(0) + ' KB');
}
