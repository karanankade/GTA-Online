import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const GAME_DIR = path.join(ROOT_DIR, 'game_files', 'App_Executables');
const USER_FILES_DIR = path.join(ROOT_DIR, 'GTA Vice City User Files');
const WASM_DIR = path.join(__dirname, 'wasm');
const MANIFEST_PATH = path.join(__dirname, 'assets-manifest.json');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8080);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mpg': 'video/mpeg',
};

function getMimeType(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

async function buildCaseInsensitiveIndex(baseDir) {
  const index = new Map();
  try {
    await fsp.access(baseDir);
  } catch {
    return index;
  }

  async function walk(dir) {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const rel = path.relative(baseDir, fullPath).split(path.sep).join('/').toLowerCase();
        index.set(rel, fullPath);
      }
    }
  }

  await walk(baseDir);
  return index;
}

function setCrossOriginHeaders(res) {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  setCrossOriginHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function serveFile(req, res, filePath) {
  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
  } catch {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  setCrossOriginHeaders(res);
  const contentType = getMimeType(filePath);
  const totalSize = stat.size;
  const rangeHeader = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', contentType);

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
      res.end();
      return;
    }

    let start = match[1] ? Number(match[1]) : 0;
    let end = match[2] ? Number(match[2]) : totalSize - 1;

    if (!match[1] && match[2]) {
      const suffixLen = Number(match[2]);
      start = Math.max(0, totalSize - suffixLen);
      end = totalSize - 1;
    }

    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
      res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
      res.end();
      return;
    }

    end = Math.min(end, totalSize - 1);
    const chunkSize = end - start + 1;

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      'Content-Length': chunkSize,
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': totalSize,
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  fs.createReadStream(filePath).pipe(res);
}

async function getStatus() {
  const hasJs = fs.existsSync(path.join(WASM_DIR, 'reVC.js'));
  const hasWasm = fs.existsSync(path.join(WASM_DIR, 'reVC.wasm'));
  const manifestReady = fs.existsSync(MANIFEST_PATH);
  return {
    hasJs,
    hasWasm,
    ready: hasJs && hasWasm && manifestReady,
    manifestReady,
    host: HOST,
    port: PORT,
  };
}

async function main() {
  const [gameIndex, userFilesIndex] = await Promise.all([
    buildCaseInsensitiveIndex(GAME_DIR),
    buildCaseInsensitiveIndex(USER_FILES_DIR),
  ]);

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        res.end('Method Not Allowed');
        return;
      }

      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(urlObj.pathname);

      if (pathname === '/api/status') {
        const status = await getStatus();
        sendJson(res, 200, status);
        return;
      }

      if (pathname.startsWith('/game/')) {
        const rel = pathname.slice('/game/'.length).replace(/^\/+/, '').toLowerCase();
        const target = gameIndex.get(rel);
        if (!target) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        await serveFile(req, res, target);
        return;
      }

      if (pathname.startsWith('/userfiles/')) {
        const rel = pathname.slice('/userfiles/'.length).replace(/^\/+/, '').toLowerCase();
        const target = userFilesIndex.get(rel);
        if (!target) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        await serveFile(req, res, target);
        return;
      }

      const safePath = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
      const staticFile = path.join(__dirname, safePath);
      if (!staticFile.startsWith(__dirname)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      await serveFile(req, res, staticFile);
    } catch (err) {
      console.error('Request error:', err);
      if (!res.headersSent) {
        res.writeHead(500);
        res.end('Internal Server Error');
      }
    }
  });

  server.listen(PORT, HOST, () => {
    console.log(`GTA Vice City WASM server listening on http://${HOST}:${PORT}`);
    console.log(`Indexed ${gameIndex.size} game files and ${userFilesIndex.size} user files.`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
