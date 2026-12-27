import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import 'dotenv/config';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const CREDENTIALS_FILE = path.resolve(process.cwd(), '.admin-credentials.json');
const SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_FOLLOWER_SHEET_EXEC_URL =
  'https://script.google.com/macros/s/AKfycbyXEQ2vjwDIK6tl0M-cgA829xE-iqf-4Ofb4uRv-lqgSkRHsdsUGg4mtELGoK5WH62U/exec';

interface ClaimedAdminCredentials {
  username: string;
  salt: string;
  hash: string;
}

interface SessionPayload {
  u: string;
  jti: string;
  exp: number;
}

const revokedJtis = new Set<string>();
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeStringEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Buffer(a), sha256Buffer(b));
}

function getEnvCredentials(): { username: string; password: string } | null {
  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = (process.env.ADMIN_PASSWORD || '').trim();
  if (username.length > 0 && password.length > 0) {
    return { username, password };
  }
  return null;
}

function readClaimedCredentials(): ClaimedAdminCredentials | null {
  try {
    if (!fs.existsSync(CREDENTIALS_FILE)) return null;
    const raw = fs.readFileSync(CREDENTIALS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ClaimedAdminCredentials>;
    if (
      typeof parsed.username === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string' &&
      parsed.username.length > 0 &&
      parsed.salt.length >= 16 &&
      parsed.hash.length >= 64
    ) {
      return { username: parsed.username, salt: parsed.salt, hash: parsed.hash };
    }
    return null;
  } catch {
    return null;
  }
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyClaimedPassword(password: string, creds: ClaimedAdminCredentials): boolean {
  const derived = crypto.scryptSync(password, creds.salt, 64);
  const stored = Buffer.from(creds.hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function createSessionToken(username: string): string {
  const payload: SessionPayload = {
    u: username,
    jti: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<SessionPayload>;
    if (
      typeof payload.u !== 'string' ||
      typeof payload.jti !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > payload.exp || revokedJtis.has(payload.jti)) {
      return null;
    }
    return { u: payload.u, jti: payload.jti, exp: payload.exp };
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : undefined;
}

function getClientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryMinutes: number } {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return { allowed: true, retryMinutes: 0 };
  }
  if (entry.count >= 8) {
    return { allowed: false, retryMinutes: Math.max(1, Math.ceil((entry.resetAt - now) / 60000)) };
  }
  return { allowed: true, retryMinutes: 0 };
}

function recordFailure(ip: string) {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearFailures(ip: string) {
  failedAttempts.delete(ip);
}

const verifyAttempts = new Map<string, { count: number; resetAt: number }>();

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

  app.get('/api/admin/status', (req, res) => {
    const envCreds = getEnvCredentials();
    const claimed = envCreds ? null : readClaimedCredentials();
    const envConfigured = Boolean(envCreds);
    const configured = envConfigured || Boolean(claimed);
    const bootstrapAvailable = !configured;

    const token = extractBearerToken(req);
    const session = verifySessionToken(token);

    res.json({
      envConfigured,
      configured,
      bootstrapAvailable,
      authenticated: Boolean(session),
      username: session?.u || null,
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    const envCreds = getEnvCredentials();
    const existingClaimed = readClaimedCredentials();
    if (envCreds || existingClaimed) {
      res.status(409).json({ error: 'حساب الأدمن مُعد مسبقاً ولا يمكن إعادة تهيئته.' });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown } | undefined;
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (username.length < 3 || username.length > 40 || !/^[a-zA-Z0-9._@-]+$/.test(username)) {
      res.status(400).json({ error: 'اسم المستخدم يجب أن يكون 3-40 حرفاً (أحرف إنجليزية وأرقام فقط).' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(password, salt);
    const record: ClaimedAdminCredentials = { username, salt, hash };

    try {
      fs.writeFileSync(CREDENTIALS_FILE, JSON.stringify(record, null, 2), { mode: 0o600, flag: 'wx' });
    } catch {
      res.status(409).json({ error: 'تم إعداد حساب الأدمن بالفعل.' });
      return;
    }

    const token = createSessionToken(username);
    res.json({ token, username });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit(ip);
    if (!limit.allowed) {
      res.status(429).json({
        error: `تم تجاوز عدد محاولات الدخول. يرجى المحاولة بعد ${limit.retryMinutes} دقيقة.`,
      });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown } | undefined;
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password || username.length > 128 || password.length > 128) {
      res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' });
      return;
    }

    const envCreds = getEnvCredentials();
    if (envCreds) {
      const userOk =
        timingSafeStringEqual(username, envCreds.username) ||
        timingSafeStringEqual(username.toLowerCase(), envCreds.username.toLowerCase());
      const passOk = timingSafeStringEqual(password, envCreds.password);
      if (!userOk || !passOk) {
        recordFailure(ip);
        res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
        return;
      }
      clearFailures(ip);
      const token = createSessionToken(envCreds.username);
      res.json({ token, username: envCreds.username });
      return;
    }

    const claimed = readClaimedCredentials();
    if (!claimed) {
      res.status(403).json({ error: 'حساب الأدمن غير مُعد بعد. قم بإنشاء بيانات الدخول أولاً.' });
      return;
    }

    const userOk = timingSafeStringEqual(username, claimed.username);
    const passOk = verifyClaimedPassword(password, claimed);
    if (!userOk || !passOk) {
      recordFailure(ip);
      res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
      return;
    }

    clearFailures(ip);
    const token = createSessionToken(claimed.username);
    res.json({ token, username: claimed.username });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    const session = verifySessionToken(token);
    if (session) {
      revokedJtis.add(session.jti);
    }
    res.json({ ok: true });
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
