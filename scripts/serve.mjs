// dist/ 를 내 컴퓨터에서만 여는 작은 서버
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, normalize, extname, sep } from 'node:path';
const root = fileURLToPath(new URL('../dist/', import.meta.url)), port = +process.env.PORT || 4182;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ics': 'text/calendar', '.xml': 'application/xml' };
createServer(async (q, r) => {
  try {
    let p = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    if (!(p + sep).startsWith(root)) throw 0;
    if (p.endsWith(sep)) p += 'index.html';
    const body = await readFile(p);
    r.writeHead(200, { 'content-type': `${mime[extname(p)] || 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-store' }).end(body);
  } catch { r.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('페이지를 찾을 수 없어요.'); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
