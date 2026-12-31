// Serves a folder on this computer: `npm run dev` for the source, `npm run preview` for the finished build.
// `npm run phone` also lets other devices on the same network open the build, to try it on a real phone.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { resolve, extname, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..', process.argv[2] || 'public');
const port = Number(process.env.PORT || 4173), host = process.argv[3] || '127.0.0.1';
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.json': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm' };
createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    // A project page lives in its own folder, so /thrustify serves thrustify/index.html.
    let file = resolve(root, `.${pathname}`);
    if (file !== root && !file.startsWith(root + sep)) throw new Error('Not found');
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
    if (!(await stat(file)).isFile()) throw new Error('Not found');
    const body = await readFile(file), headers = { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' };
    // Safari only plays a video when it can ask for one piece of the file at a time.
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), from = Number(range?.[1]), to = Math.min(body.length - 1, range?.[2] ? Number(range[2]) : Infinity);
    if (range && from <= to) {
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${from}-${to}/${body.length}` });
      return res.end(body.subarray(from, to + 1));
    }
    res.writeHead(200, headers);
    res.end(body);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); }
}).listen(port, host, () => {
  console.log(`Portfolio: http://localhost:${port}`);
  if (host === '0.0.0.0') for (const { address, family, internal } of Object.values(networkInterfaces()).flat()) if (family === 'IPv4' && !internal) console.log(`On a phone on the same Wi-Fi: http://${address}:${port}`);
});
