import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import 'dotenv/config';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ADMIN_EMAIL = 'sereina1211@gmail.com';
const DEFAULT_FOLLOWER_SHEET_EXEC_URL =
  'https://script.google.com/macros/s/AKfycbyXEQ2vjwDIK6tl0M-cgA829xE-iqf-4Ofb4uRv-lqgSkRHsdsUGg4mtELGoK5WH62U/exec';

interface FirebaseServerConfig {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
}

function loadFirebaseServerConfig(): FirebaseServerConfig {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<FirebaseServerConfig>;
  if (!raw.apiKey || !raw.projectId) {
    throw new Error('Missing apiKey or projectId in firebase-applet-config.json');
  }
  return {
    apiKey: raw.apiKey,
    projectId: raw.projectId,
    firestoreDatabaseId: raw.firestoreDatabaseId || 'syria3d-db',
  };
}

const FIREBASE_CFG = loadFirebaseServerConfig();

const VALID_GOVERNORATE_NEIGHBORHOODS: Record<string, Set<string>> = {
  damascus: new Set([
    'damascus-bab-touma',
    'damascus-hamidiyah',
    'damascus-malki',
    'damascus-mezzeh',
    'damascus-shaalan',
  ]),
  'rif-dimashq': new Set([
    'rif-bloudan',
    'rif-maaloula',
    'rif-zabadani',
    'rif-jaramana',
    'rif-sayyida-zaynab',
  ]),
  aleppo: new Set([
    'aleppo-citadel',
    'aleppo-aziziyeh',
    'aleppo-jamiliyah',
    'aleppo-furqan',
    'aleppo-shahbaa',
  ]),
  homs: new Set([
    'homs-clock-square',
    'homs-waer',
    'homs-hamra',
    'homs-akrama',
    'homs-khalidiyah',
  ]),
  hama: new Set([
    'hama-noria',
    'hama-hader',
    'hama-dabbagha',
    'hama-qusour',
    'hama-alamain',
  ]),
  idlib: new Set([
    'idlib-clock',
    'idlib-kourniche',
    'idlib-university',
    'idlib-dabeet',
    'idlib-qalaa',
  ]),
  latakia: new Set([
    'latakia-corniche',
    'latakia-ziraa',
    'latakia-american-st',
    'latakia-project7',
    'latakia-slenfeh',
  ]),
  tartus: new Set([
    'tartus-corniche',
    'tartus-arwad-view',
    'tartus-mina',
    'tartus-hamrat',
    'tartus-mashta',
  ]),
};

const VALID_HOUSE_STYLES = new Set(['damascene', 'aleppine', 'coastal', 'modern']);

const verifyAttempts = new Map<string, { count: number; resetAt: number }>();
const houseCreateAttempts = new Map<string, { count: number; resetAt: number }>();
let cachedGcpToken: { token: string; expiresAt: number } | null = null;

function getClientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkRateBucket(
  bucket: Map<string, { count: number; resetAt: number }>,
  key: string,
  maxPerMin: number,
): boolean {
  const now = Date.now();
  const entry = bucket.get(key);
  if (!entry || now > entry.resetAt) {
    if (bucket.size > 5000) bucket.clear();
    bucket.set(key, { count: 1, resetAt: now + 60 * 1000 });
    return true;
  }
  if (entry.count >= maxPerMin) {
    return false;
  }
  entry.count += 1;
  return true;
}

function checkVerifyRateLimit(ip: string): boolean {
  return checkRateBucket(verifyAttempts, ip, 30);
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || idToken.length > 8192) return null;
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_CFG.apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean; disabled?: boolean }>;
  };
  const user = data.users?.[0];
  if (!user || user.disabled || !user.localId || !/^[a-zA-Z0-9_-]{1,128}$/.test(user.localId)) {
    return null;
  }
  return {
    uid: user.localId,
    email: String(user.email || '').toLowerCase(),
    emailVerified: Boolean(user.emailVerified),
  };
}

async function getGcpAccessToken(): Promise<string> {
  const now = Date.now();
  if (cachedGcpToken && now < cachedGcpToken.expiresAt) {
    return cachedGcpToken.token;
  }
  const res = await fetch(
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
    {
      headers: { 'Metadata-Flavor': 'Google' },
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!res.ok) {
    throw new Error(`Metadata token request failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Metadata token response missing access_token');
  }
  const ttlMs = Math.max(30, Number(data.expires_in || 300) - 60) * 1000;
  cachedGcpToken = { token: data.access_token, expiresAt: now + ttlMs };
  return data.access_token;
}

async function countUserHouses(accessToken: string, uid: string): Promise<number> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_CFG.projectId)}/databases/${encodeURIComponent(FIREBASE_CFG.firestoreDatabaseId)}/documents:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'houses' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'ownerUid' },
            op: 'EQUAL',
            value: { stringValue: uid },
          },
        },
        select: { fields: [{ fieldPath: 'ownerUid' }] },
        limit: 4,
      },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Firestore runQuery failed with HTTP ${res.status}`);
  }
  const rows = (await res.json()) as Array<{ document?: unknown }>;
  return rows.filter((r) => Boolean(r.document)).length;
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

  app.post('/api/houses', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateBucket(houseCreateAttempts, `ip:${ip}`, 10)) {
      res.status(429).json({
        error: 'تم إرسال طلبات بناء كثيرة خلال دقيقة. يرجى الانتظار قليلاً ثم المحاولة.',
      });
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUser = await verifyFirebaseIdToken(idToken).catch(() => null);
    if (!verifiedUser) {
      res.status(401).json({
        error: 'يرجى تسجيل الدخول بحساب Google أولاً لتوثيق بناء بيتك.',
      });
      return;
    }

    if (!checkRateBucket(houseCreateAttempts, `uid:${verifiedUser.uid}`, 10)) {
      res.status(429).json({
        error: 'تم إرسال طلبات بناء كثيرة من حسابك. يرجى المحاولة بعد دقيقة.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawHandle = typeof body?.instagramHandle === 'string' ? body.instagramHandle.trim() : '';
    const cleanHandle = rawHandle.replace(/^@+/, '').trim();
    if (!/^[a-zA-Z0-9._]{2,40}$/.test(cleanHandle)) {
      res.status(400).json({
        error: 'يرجى كتابة اسم حساب إنستغرام صحيح (أحرف إنجليزية، أرقام، نقطة أو _ فقط).',
      });
      return;
    }

    const govId = typeof body?.governorateId === 'string' ? body.governorateId.trim() : '';
    const hoodSet = VALID_GOVERNORATE_NEIGHBORHOODS[govId];
    const neighborhoodId = typeof body?.neighborhoodId === 'string' ? body.neighborhoodId.trim() : '';
    if (!hoodSet || !hoodSet.has(neighborhoodId)) {
      res.status(400).json({ error: 'المحافظة أو الحي المختار غير صالح.' });
      return;
    }

    const style = typeof body?.style === 'string' ? body.style.trim() : '';
    if (!VALID_HOUSE_STYLES.has(style)) {
      res.status(400).json({ error: 'طراز البيت المختار غير صالح.' });
      return;
    }

    const rawColor = typeof body?.accentColor === 'string' ? body.accentColor.trim() : '#e2a84b';
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#e2a84b';
    const floors = Math.max(1, Math.min(4, Math.round(Number(body?.floors) || 2)));
    const plotIndex = Math.max(0, Math.min(5000, Math.round(Number(body?.plotIndex) || 0)));
    const welcomeNote =
      typeof body?.welcomeNote === 'string' ? body.welcomeNote.trim().slice(0, 200) : '';

    try {
      // Authoritative server-side check against the followers & comments Google Sheet
      const execUrl = getFollowerSheetExecUrl();
      let sheetRes = await queryFollowerSheet(execUrl, cleanHandle);
      if (!sheetRes.found) {
        const withAt = await queryFollowerSheet(execUrl, `@${cleanHandle}`);
        if (withAt.found) sheetRes = withAt;
      }
      if (!sheetRes.found) {
        res.status(403).json({
          error: `عذراً، لا يمكن بناء البيت لأن الحساب (@${cleanHandle}) غير موجود في قائمة المتابعين والمعلّقين.`,
        });
        return;
      }

      const accessToken = await getGcpAccessToken();
      const isAdminCaller = verifiedUser.emailVerified && verifiedUser.email === ADMIN_EMAIL;
      if (!isAdminCaller) {
        const existingCount = await countUserHouses(accessToken, verifiedUser.uid);
        if (existingCount >= 3) {
          res.status(429).json({
            error: 'لقد وصلت إلى الحد الأقصى لبناء البيوت (3 بيوت لكل حساب Google).',
          });
          return;
        }
      }

      const handleHash = crypto
        .createHash('sha256')
        .update(cleanHandle.toLowerCase())
        .digest('hex')
        .slice(0, 20);
      const docId = `house_${handleHash}`;
      const formattedHandle = `@${cleanHandle}`;
      const nowIso = new Date().toISOString();

      const fields: Record<string, unknown> = {
        ownerUid: { stringValue: verifiedUser.uid },
        instagramHandle: { stringValue: formattedHandle },
        governorateId: { stringValue: govId },
        neighborhoodId: { stringValue: neighborhoodId },
        style: { stringValue: style },
        accentColor: { stringValue: accentColor },
        floors: { integerValue: String(floors) },
        plotIndex: { integerValue: String(plotIndex) },
        followerConfirmed: { booleanValue: true },
        isPublic: { booleanValue: true },
        createdAt: { timestampValue: nowIso },
        updatedAt: { timestampValue: nowIso },
      };
      if (welcomeNote.length > 0) {
        fields.welcomeNote = { stringValue: welcomeNote };
      }

      const createUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_CFG.projectId)}/databases/${encodeURIComponent(FIREBASE_CFG.firestoreDatabaseId)}/documents/houses?documentId=${encodeURIComponent(docId)}`;
      const createRes = await fetch(createUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fields }),
        signal: AbortSignal.timeout(12000),
      });

      if (createRes.status === 409) {
        res.status(409).json({
          error: `يوجد بالفعل بيت مبني باسم الحساب (${formattedHandle})! يمكنك البحث عنه والانتقال إليه مباشرة من «دوّر بيتك».`,
        });
        return;
      }

      if (!createRes.ok) {
        const errBody = await createRes.text().catch(() => '');
        console.error('Firestore REST house create error:', createRes.status, errBody);
        res.status(502).json({
          error: 'تعذر حفظ البيت في قاعدة البيانات حالياً، يرجى المحاولة مرة أخرى.',
        });
        return;
      }

      res.status(201).json({ id: docId, instagramHandle: formattedHandle });
    } catch (err) {
      console.error('Server house creation failed:', err);
      res.status(502).json({
        error: 'تعذر إتمام عملية التحقق وبناء البيت حالياً، يرجى المحاولة بعد قليل.',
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
