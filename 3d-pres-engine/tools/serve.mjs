#!/usr/bin/env node
// A static web server without caching, so that a reload always shows the code as it is now.
//   node tools/serve.mjs [folder] [port]        default: the current folder, 8000
import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream', '.ktx2': 'image/ktx2',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.wasm': 'application/wasm',
};

export function serve(root, port = 0, host = '127.0.0.1') {
  root = resolve(root);
  const server = http.createServer((req, res) => {
    let path;
    try { path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname))); } catch { res.writeHead(400).end(); return; }
    if (path !== root && !path.startsWith(root + (root.endsWith('/') ? '' : '/')) && process.platform !== 'win32') { res.writeHead(403).end(); return; }
    if (existsSync(path) && statSync(path).isDirectory()) {
      if (!req.url.split('?')[0].endsWith('/')) { res.writeHead(301, { Location: `${req.url.split('?')[0]}/${req.url.includes('?') ? `?${req.url.split('?')[1]}` : ''}` }).end(); return; }
      path = join(path, 'index.html');
    }
    if (!existsSync(path)) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end(`Not found: ${req.url}`); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(path).toLowerCase()] || 'application/octet-stream', 'Content-Length': statSync(path).size, 'Cache-Control': 'no-store' });
    if (req.method === 'HEAD') res.end(); else createReadStream(path).pipe(res);
  });
  return new Promise((ok, no) => { server.on('error', no); server.listen(port, host, () => ok({ server, port: server.address().port, url: `http://${host}:${server.address().port}/` })); });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [root = '.', port = '8000'] = process.argv.slice(2);
  serve(root, +port).then((s) => console.log(`Serving ${resolve(root)}\n  ${s.url}\nStop with Ctrl+C`), (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is taken: node tools/serve.mjs ${root} ${+port + 1}` : e.message); process.exit(1); });
}
