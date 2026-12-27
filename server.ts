import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import 'dotenv/config';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const DEFAULT_FOLLOWER_SHEET_EXEC_URL =
  'https://script.google.com/macros/s/AKfycbyXEQ2vjwDIK6tl0M-cgA829xE-iqf-4Ofb4uRv-lqgSkRHsdsUGg4mtELGoK5WH62U/exec';

const verifyAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkVerifyRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = verifyAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    verifyAttempts.set(ip, { count: 1, resetAt: now + 60 * 1000 });
    return true;
  }
  if (entry.count >= 30) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getFollowerSheetExecUrl(): URL {
  const envRaw = (process.env.FOLLOWER_SHEET_EXEC_URL || '').trim();
  if (envRaw) {
    try {
      const parsedEnv = new URL(envRaw);
      if (parsedEnv.protocol === 'https:' && parsedEnv.hostname === 'script.google.com') {
        return parsedEnv;
      }
    } catch {
      // Ignore malformed env value and fall back to verified default URL
    }
  }
  return new URL(DEFAULT_FOLLOWER_SHEET_EXEC_URL);
}

interface SheetCheckResult {
  found: boolean;
  count: number;
}

async function queryFollowerSheet(execUrl: URL, candidateUsername: string): Promise<SheetCheckResult> {
  const target = new URL(execUrl.toString());
  target.searchParams.set('name', candidateUsername);
  target.searchParams.set('username', candidateUsername);
  target.searchParams.set('user', candidateUsername);
  target.searchParams.set('handle', candidateUsername);

  const response = await fetch(target.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`Sheet check failed with HTTP ${response.status}`);
  }

  const finalHost = new URL(response.url || target.toString()).hostname;
  if (
    finalHost !== 'script.google.com' &&
    !finalHost.endsWith('.googleusercontent.com') &&
    finalHost !== 'googleusercontent.com'
  ) {
    throw new Error('Unexpected redirect host from follower verification service.');
  }

  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON response from follower verification service.');
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const rawFlag = obj.found ?? obj.verified ?? obj.exists ?? obj.ok;
    const found =
      rawFlag === true ||
      (typeof rawFlag === 'string' && rawFlag.trim().toLowerCase() === 'true');
    const rawCount = Number(obj.count ?? (found ? 1 : 0));
    const count = found && Number.isFinite(rawCount) && rawCount > 0 ? rawCount : found ? 1 : 0;
    return { found, count };
  }

  return { found: false, count: 0 };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.post('/api/verify-follower', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkVerifyRateLimit(ip)) {
      res.status(429).json({
        found: false,
        count: 0,
        error: 'تم إرسال طلبات تحقق كثيرة خلال دقيقة. يرجى الانتظار قليلاً ثم المحاولة.',
      });
      return;
    }

    const body = req.body as { username?: unknown } | undefined;
    const rawUsername = typeof body?.username === 'string' ? body.username.trim() : '';
    const cleanHandle = rawUsername.replace(/^@+/, '').trim();

    if (!cleanHandle || cleanHandle.length < 2 || cleanHandle.length > 40 || !/^[a-zA-Z0-9._]+$/.test(cleanHandle)) {
      res.status(400).json({
        found: false,
        count: 0,
        error: 'يرجى كتابة اسم حساب إنستغرام صحيح (أحرف إنجليزية، أرقام، نقطة أو _ فقط).',
      });
      return;
    }

    try {
      const execUrl = getFollowerSheetExecUrl();
      let result = await queryFollowerSheet(execUrl, cleanHandle);
      if (!result.found) {
        const withAtResult = await queryFollowerSheet(execUrl, `@${cleanHandle}`);
        if (withAtResult.found) {
          result = withAtResult;
        }
      }
      res.json({
        found: result.found,
        count: result.count,
        username: `@${cleanHandle}`,
      });
    } catch (err) {
      console.error('Follower verification error:', err);
      res.status(502).json({
        found: false,
        count: 0,
        error: 'تعذر الاتصال بقائمة التحقق حالياً، يرجى المحاولة مرة أخرى.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const MIME_TYPES: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.webmanifest': 'application/manifest+json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.woff2': 'font/woff2',
    };
    const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg']);
    const compressedCache = new Map<string, { raw: Buffer; br?: Buffer; gzip?: Buffer; contentType: string; etag: string }>();

    const loadStaticEntry = (filePath: string) => {
      const cached = compressedCache.get(filePath);
      if (cached) return cached;
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
      const raw = fs.readFileSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const etag = `"${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16)}"`;
      const entry: { raw: Buffer; br?: Buffer; gzip?: Buffer; contentType: string; etag: string } = {
        raw,
        contentType,
        etag,
      };
      if (COMPRESSIBLE_EXTS.has(ext) && raw.length >= 512) {
        entry.br = zlib.brotliCompressSync(raw, {
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 },
        });
        entry.gzip = zlib.gzipSync(raw, { level: 6 });
      }
      if (compressedCache.size < 120) {
        compressedCache.set(filePath, entry);
      }
      return entry;
    };

    const sendCompressedFile = (req: express.Request, res: express.Response, filePath: string, cacheControl: string) => {
      const entry = loadStaticEntry(filePath);
      if (!entry) return false;

      res.setHeader('Content-Type', entry.contentType);
      res.setHeader('Cache-Control', cacheControl);
      res.setHeader('ETag', entry.etag);
      res.setHeader('Vary', 'Accept-Encoding');

      if (req.headers['if-none-match'] === entry.etag) {
        res.status(304).end();
        return true;
      }

      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      if (entry.br && /\bbr\b/i.test(acceptEncoding)) {
        res.setHeader('Content-Encoding', 'br');
        res.end(entry.br);
      } else if (entry.gzip && /\bgzip\b/i.test(acceptEncoding)) {
        res.setHeader('Content-Encoding', 'gzip');
        res.end(entry.gzip);
      } else {
        res.end(entry.raw);
      }
      return true;
    };

    app.use((req, res, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/')) {
        next();
        return;
      }
      const cleanPath = path.posix.normalize(req.path).replace(/^\/+/, '');
      if (!cleanPath || cleanPath.includes('..')) {
        next();
        return;
      }
      const candidate = path.resolve(distDir, cleanPath);
      if (!candidate.startsWith(distDir + path.sep)) {
        next();
        return;
      }
      const isHashedAsset = cleanPath.startsWith('assets/');
      const isNoCacheFile = cleanPath === 'sw.js' || cleanPath === 'index.html';
      const cacheControl = isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : isNoCacheFile
          ? 'no-cache'
          : 'public, max-age=86400';

      if (sendCompressedFile(req, res, candidate, cacheControl)) {
        return;
      }
      next();
    });

    app.use(express.static(distDir, { maxAge: '1d' }));
    app.get('*', (req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (!sendCompressedFile(req, res, indexFile, 'no-cache')) {
        res.sendFile(indexFile);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
