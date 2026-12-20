import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

const port = Number(process.env.PORT || 4173);
const host = process.env.GMAP_HOST || '127.0.0.1';

createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    const path = pathname === '/' ? '/index.html' : pathname;
    const contentType = types[extname(path)];
    if (!contentType || !/^\/(?:index\.html|src\/[\w.-]+|assets\/(?:[\w.-]+\/)*[\w.-]+)$/.test(path)) {
      response.writeHead(404).end();
      return;
    }

    const file = await readFile(new URL(`..${path}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' });
    response.end(request.method === 'HEAD' ? undefined : file);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}).listen(port, host, () => console.log(`RoadMap is running at http://${host}:${port}`));
