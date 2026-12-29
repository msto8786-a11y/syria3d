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

const VALID_GOVERNORATES = [
  'damascus',
  'rif-dimashq',
  'aleppo',
  'homs',
  'hama',
  'idlib',
  'latakia',
  'tartus',
] as const;

const VALID_GOVERNORATE_SET = new Set<string>(VALID_GOVERNORATES);

const VALID_GOVERNORATE_NEIGHBORHOODS: Record<string, string[]> = {
  damascus: [
    'damascus-bab-touma',
    'damascus-hamidiyah',
    'damascus-malki',
    'damascus-mezzeh',
    'damascus-shaalan',
  ],
  'rif-dimashq': [
    'rif-bloudan',
    'rif-maaloula',
    'rif-zabadani',
    'rif-jaramana',
    'rif-sayyida-zaynab',
  ],
  aleppo: [
    'aleppo-citadel',
    'aleppo-aziziyeh',
    'aleppo-jamiliyah',
    'aleppo-furqan',
    'aleppo-shahbaa',
  ],
  homs: [
    'homs-clock-square',
    'homs-waer',
    'homs-hamra',
    'homs-akrama',
    'homs-khalidiyah',
  ],
  hama: [
    'hama-noria',
    'hama-hader',
    'hama-dabbagha',
    'hama-qusour',
    'hama-alamain',
  ],
  idlib: [
    'idlib-clock',
    'idlib-kourniche',
    'idlib-university',
    'idlib-dabeet',
    'idlib-qalaa',
  ],
  latakia: [
    'latakia-corniche',
    'latakia-ziraa',
    'latakia-american-st',
    'latakia-project7',
    'latakia-slenfeh',
  ],
  tartus: [
    'tartus-corniche',
    'tartus-arwad-view',
    'tartus-mina',
    'tartus-hamrat',
    'tartus-mashta',
  ],
};

const VALID_HOUSE_STYLES = new Set(['damascene', 'aleppine', 'coastal', 'modern']);
const HOUSE_COLOR_PALETTE = ['#e2a84b', '#d97b43', '#38bdf8', '#4ade80', '#f43f5e', '#a78bfa'];

interface ServerHouseRecord {
  id: string;
  ownerUid: string;
  instagramHandle: string;
  governorateId: string;
  neighborhoodId: string;
  style: string;
  accentColor: string;
  floors: number;
  plotIndex: number;
  welcomeNote?: string;
  followerConfirmed: boolean;
  isPublic: boolean;
}

interface BattleDropEntry {
  id: string;
  govId: string;
  actor: string;
  points: number;
  source: 'rally' | 'comment' | 'house';
  ts: number;
}

interface BattleRoundState {
  roundId: string;
  scores: Record<string, number>;
  totalSoldiers: number;
  recentDrops: BattleDropEntry[];
}

interface MapStatsCache {
  expiresAt: number;
  totalHouses: number;
  housesByGov: Record<string, number>;
  housesByHood: Record<string, number>;
  topHouses: ServerHouseRecord[];
  allPublicHouses: ServerHouseRecord[];
}

const verifyAttempts = new Map<string, { count: number; resetAt: number }>();
const houseCreateAttempts = new Map<string, { count: number; resetAt: number }>();
const searchAttempts = new Map<string, { count: number; resetAt: number }>();
const rallyCooldowns = new Map<string, number>();
const rallyIpAttempts = new Map<string, { count: number; resetAt: number }>();
const protectIpAttempts = new Map<string, { count: number; resetAt: number }>();

let cachedGcpToken: { token: string; expiresAt: number } | null = null;
let mapStatsCache: MapStatsCache | null = null;
const hoodChunkCache = new Map<string, { expiresAt: number; houses: ServerHouseRecord[] }>();

function invalidateHouseCaches(neighborhoodId?: string) {
  mapStatsCache = null;
  if (neighborhoodId) {
    hoodChunkCache.delete(neighborhoodId);
  } else {
    hoodChunkCache.clear();
  }
}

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

function getDamascusRoundId(now = new Date()): string {
  const damascusMs = now.getTime() + 3 * 60 * 60 * 1000;
  const d = new Date(damascusMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getHandleHash(cleanHandle: string): string {
  return crypto
    .createHash('sha256')
    .update(cleanHandle.toLowerCase())
    .digest('hex')
    .slice(0, 20);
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

function firestoreBaseDocsUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_CFG.projectId)}/databases/${encodeURIComponent(FIREBASE_CFG.firestoreDatabaseId)}/documents`;
}

type FsVal = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  mapValue?: { fields?: Record<string, FsVal> };
  arrayValue?: { values?: FsVal[] };
};

function parseHouseRestDoc(docObj: { name?: string; fields?: Record<string, FsVal> }): ServerHouseRecord | null {
  if (!docObj.name || !docObj.fields) return null;
  const f = docObj.fields;
  const id = docObj.name.split('/').pop() || '';
  if (!id) return null;
  const isPublic = Boolean(f.isPublic?.booleanValue);
  return {
    id,
    ownerUid: String(f.ownerUid?.stringValue || ''),
    instagramHandle: String(f.instagramHandle?.stringValue || ''),
    governorateId: String(f.governorateId?.stringValue || 'damascus'),
    neighborhoodId: String(f.neighborhoodId?.stringValue || 'damascus-bab-touma'),
    style: String(f.style?.stringValue || 'damascene'),
    accentColor: String(f.accentColor?.stringValue || '#e2a84b'),
    floors: Math.max(1, Math.min(4, Number(f.floors?.integerValue || f.floors?.doubleValue || 2))),
    plotIndex: Number(f.plotIndex?.integerValue || f.plotIndex?.doubleValue || 0),
    welcomeNote: f.welcomeNote?.stringValue ? String(f.welcomeNote.stringValue) : undefined,
    followerConfirmed: Boolean(f.followerConfirmed?.booleanValue),
    isPublic,
  };
}

async function fetchMapStatsCached(): Promise<MapStatsCache> {
  const now = Date.now();
  if (mapStatsCache && now < mapStatsCache.expiresAt) {
    return mapStatsCache;
  }
  const accessToken = await getGcpAccessToken();
  const res = await fetch(`${firestoreBaseDocsUrl()}:runQuery`, {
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
            field: { fieldPath: 'isPublic' },
            op: 'EQUAL',
            value: { booleanValue: true },
          },
        },
        limit: 2000,
      },
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`Firestore map stats query failed with HTTP ${res.status}`);
  }
  const rows = (await res.json()) as Array<{ document?: { name?: string; fields?: Record<string, FsVal> } }>;
  const allPublicHouses: ServerHouseRecord[] = [];
  const housesByGov: Record<string, number> = {};
  const housesByHood: Record<string, number> = {};

  for (const row of rows) {
    if (!row.document) continue;
    const h = parseHouseRestDoc(row.document);
    if (!h || !h.isPublic) continue;
    allPublicHouses.push(h);
    housesByGov[h.governorateId] = (housesByGov[h.governorateId] || 0) + 1;
    housesByHood[h.neighborhoodId] = (housesByHood[h.neighborhoodId] || 0) + 1;
  }

  const topHouses = [...allPublicHouses]
    .sort((a, b) => {
      if (b.floors !== a.floors) return b.floors - a.floors;
      return a.instagramHandle.localeCompare(b.instagramHandle);
    })
    .slice(0, 50);

  mapStatsCache = {
    expiresAt: now + 15 * 1000,
    totalHouses: allPublicHouses.length,
    housesByGov,
    housesByHood,
    topHouses,
    allPublicHouses,
  };
  return mapStatsCache;
}

async function fetchNeighborhoodHousesChunk(neighborhoodId: string): Promise<ServerHouseRecord[]> {
  const now = Date.now();
  const cached = hoodChunkCache.get(neighborhoodId);
  if (cached && now < cached.expiresAt) {
    return cached.houses;
  }
  const accessToken = await getGcpAccessToken();
  const res = await fetch(`${firestoreBaseDocsUrl()}:runQuery`, {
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
            field: { fieldPath: 'neighborhoodId' },
            op: 'EQUAL',
            value: { stringValue: neighborhoodId },
          },
        },
        limit: 500,
      },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Firestore neighborhood chunk query failed with HTTP ${res.status}`);
  }
  const rows = (await res.json()) as Array<{ document?: { name?: string; fields?: Record<string, FsVal> } }>;
  const houses: ServerHouseRecord[] = [];
  for (const row of rows) {
    if (!row.document) continue;
    const h = parseHouseRestDoc(row.document);
    if (h && h.isPublic) houses.push(h);
  }
  if (hoodChunkCache.size > 60) hoodChunkCache.clear();
  hoodChunkCache.set(neighborhoodId, { expiresAt: now + 10 * 1000, houses });
  return houses;
}

async function getHouseByIdRest(accessToken: string, docId: string): Promise<ServerHouseRecord | null> {
  const res = await fetch(`${firestoreBaseDocsUrl()}/houses/${encodeURIComponent(docId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore GET house failed with HTTP ${res.status}`);
  const docObj = (await res.json()) as { name?: string; fields?: Record<string, FsVal> };
  return parseHouseRestDoc(docObj);
}

async function countUserHouses(accessToken: string, uid: string): Promise<number> {
  const res = await fetch(`${firestoreBaseDocsUrl()}:runQuery`, {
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

async function getBattleRoundRest(accessToken: string, roundId: string): Promise<BattleRoundState> {
  const empty: BattleRoundState = {
    roundId,
    scores: {},
    totalSoldiers: 0,
    recentDrops: [],
  };
  const res = await fetch(`${firestoreBaseDocsUrl()}/battleRounds/${encodeURIComponent(roundId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return empty;
  if (!res.ok) throw new Error(`Firestore GET battleRound failed with HTTP ${res.status}`);
  const docObj = (await res.json()) as { fields?: Record<string, FsVal> };
  const f = docObj.fields || {};
  const scores: Record<string, number> = {};
  const scoreFields = f.scores?.mapValue?.fields || {};
  for (const [k, v] of Object.entries(scoreFields)) {
    if (VALID_GOVERNORATE_SET.has(k)) {
      scores[k] = Number(v.integerValue || v.doubleValue || 0);
    }
  }
  const recentDrops: BattleDropEntry[] = [];
  const rawDrops = f.recentDrops?.arrayValue?.values || [];
  for (const item of rawDrops) {
    const mf = item.mapValue?.fields;
    if (!mf) continue;
    const govId = String(mf.govId?.stringValue || '');
    if (!VALID_GOVERNORATE_SET.has(govId)) continue;
    recentDrops.push({
      id: String(mf.id?.stringValue || ''),
      govId,
      actor: String(mf.actor?.stringValue || 'متابع').slice(0, 44),
      points: Math.max(1, Number(mf.points?.integerValue || 1)),
      source:
        mf.source?.stringValue === 'comment' || mf.source?.stringValue === 'house'
          ? mf.source.stringValue
          : 'rally',
      ts: Number(mf.ts?.integerValue || Date.now()),
    });
  }
  const totalSoldiers = Number(
    f.totalSoldiers?.integerValue ||
      Object.values(scores).reduce((sum, n) => sum + n, 0),
  );
  return { roundId, scores, totalSoldiers, recentDrops };
}

async function addBattleSoldiersRest(
  accessToken: string,
  govId: string,
  points: number,
  actor: string,
  source: 'rally' | 'comment' | 'house',
): Promise<BattleRoundState> {
  const roundId = getDamascusRoundId();
  const current = await getBattleRoundRest(accessToken, roundId);
  const safePts = Math.max(1, Math.min(500, Math.round(points)));
  current.scores[govId] = (current.scores[govId] || 0) + safePts;
  current.totalSoldiers = Object.values(current.scores).reduce((sum, n) => sum + n, 0);

  const drop: BattleDropEntry = {
    id: `drop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    govId,
    actor: actor.trim().slice(0, 44) || 'متابع سوري',
    points: safePts,
    source,
    ts: Date.now(),
  };
  current.recentDrops = [drop, ...current.recentDrops].slice(0, 18);

  const scoreFields: Record<string, FsVal> = {};
  for (const [k, v] of Object.entries(current.scores)) {
    if (VALID_GOVERNORATE_SET.has(k) && v > 0) {
      scoreFields[k] = { integerValue: String(v) };
    }
  }
  const dropValues: FsVal[] = current.recentDrops.map((d) => ({
    mapValue: {
      fields: {
        id: { stringValue: d.id },
        govId: { stringValue: d.govId },
        actor: { stringValue: d.actor },
        points: { integerValue: String(d.points) },
        source: { stringValue: d.source },
        ts: { integerValue: String(d.ts) },
      },
    },
  }));

  const patchUrl = `${firestoreBaseDocsUrl()}/battleRounds/${encodeURIComponent(roundId)}`;
  const patchRes = await fetch(patchUrl, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        roundId: { stringValue: roundId },
        scores: { mapValue: { fields: scoreFields } },
        totalSoldiers: { integerValue: String(current.totalSoldiers) },
        recentDrops: { arrayValue: { values: dropValues } },
        updatedAt: { timestampValue: new Date().toISOString() },
      },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!patchRes.ok) {
    const errText = await patchRes.text().catch(() => '');
    throw new Error(`Firestore battleRound PATCH failed (${patchRes.status}): ${errText}`);
  }
  return current;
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

async function verifyHandleInSheet(cleanHandle: string): Promise<SheetCheckResult> {
  const execUrl = getFollowerSheetExecUrl();
  let result = await queryFollowerSheet(execUrl, cleanHandle);
  if (!result.found) {
    const withAt = await queryFollowerSheet(execUrl, `@${cleanHandle}`);
    if (withAt.found) result = withAt;
  }
  return result;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  // Lightweight cached landing stats (so the 3D Syria Map never downloads thousands of houses on startup)
  app.get('/api/map-stats', async (_req, res) => {
    try {
      const stats = await fetchMapStatsCached();
      res.setHeader('Cache-Control', 'public, max-age=10');
      res.json({
        totalHouses: stats.totalHouses,
        housesByGov: stats.housesByGov,
        housesByHood: stats.housesByHood,
        topHouses: stats.topHouses,
      });
    } catch (err) {
      console.error('map-stats error:', err);
      res.status(503).json({
        totalHouses: 0,
        housesByGov: {},
        housesByHood: {},
        topHouses: [],
        fallback: true,
      });
    }
  });

  // True Chunk Loading: fetch only the active neighborhood's houses
  app.get('/api/neighborhood-houses', async (req, res) => {
    const gov = typeof req.query.gov === 'string' ? req.query.gov.trim() : '';
    const hood = typeof req.query.hood === 'string' ? req.query.hood.trim() : '';
    const validHoods = VALID_GOVERNORATE_NEIGHBORHOODS[gov];
    if (!validHoods || !validHoods.includes(hood)) {
      res.status(400).json({ error: 'المحافظة أو الحي مو صحيح.' });
      return;
    }
    try {
      const houses = await fetchNeighborhoodHousesChunk(hood);
      res.setHeader('Cache-Control', 'public, max-age=8');
      res.json({ houses });
    } catch (err) {
      console.error('neighborhood-houses error:', err);
      res.status(503).json({ houses: [], fallback: true });
    }
  });

  // Instant House Search + Automatic Google Sheet Check for @Syria3d.sy commenters
  app.get('/api/houses/search', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateBucket(searchAttempts, ip, 30)) {
      res.status(429).json({ error: 'استنى شوي وجرّب تدور مرة تانية.' });
      return;
    }
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const clean = rawQ.replace(/^@+/, '').trim().slice(0, 40);
    if (!clean) {
      try {
        const stats = await fetchMapStatsCached();
        res.json({ exactMatch: null, results: stats.topHouses.slice(0, 25), inFollowerSheet: false, matchCount: 0 });
      } catch {
        res.json({ exactMatch: null, results: [], inFollowerSheet: false, matchCount: 0 });
      }
      return;
    }

    try {
      const accessToken = await getGcpAccessToken();
      let exactMatch: ServerHouseRecord | null = null;
      if (/^[a-zA-Z0-9._]{2,40}$/.test(clean)) {
        const docId = `house_${getHandleHash(clean)}`;
        const candidate = await getHouseByIdRest(accessToken, docId);
        if (candidate && candidate.isPublic) {
          exactMatch = candidate;
        }
      }

      const stats = await fetchMapStatsCached();
      const lowerQ = clean.toLowerCase();
      const results = stats.allPublicHouses
        .filter((h) => h.instagramHandle.toLowerCase().includes(lowerQ))
        .slice(0, 25);

      if (!exactMatch) {
        const exactInList = results.find(
          (h) => h.instagramHandle.replace(/^@+/, '').toLowerCase() === lowerQ,
        );
        if (exactInList) exactMatch = exactInList;
      }

      let inFollowerSheet = false;
      let matchCount = 0;
      if (!exactMatch && /^[a-zA-Z0-9._]{2,40}$/.test(clean)) {
        try {
          const sheetRes = await verifyHandleInSheet(clean);
          inFollowerSheet = sheetRes.found;
          matchCount = sheetRes.count;
        } catch {
          // Non-fatal if sheet is momentarily busy
        }
      }

      res.json({
        exactMatch,
        results,
        inFollowerSheet,
        matchCount,
        cleanHandle: clean,
      });
    } catch (err) {
      console.error('house search error:', err);
      res.status(503).json({
        exactMatch: null,
        results: [],
        inFollowerSheet: false,
        matchCount: 0,
        error: 'تعذّر البحث هلق، جرّب بعد لحظة.',
      });
    }
  });

  app.post('/api/verify-follower', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateBucket(verifyAttempts, ip, 30)) {
      res.status(429).json({
        found: false,
        count: 0,
        error: 'انبعت طلبات تحقق كتير بدقيقة وحدة. استنى شوي وجرّب تاني.',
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
        error: 'اكتب يوزر إنستغرام صحيح (حروف إنكليزي وأرقام ونقطة أو _ بس).',
      });
      return;
    }

    try {
      const result = await verifyHandleInSheet(cleanHandle);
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
        error: 'ما قدرنا نتصل بقائمة المعلّقين هلق، جرّب مرة تانية.',
      });
    }
  });

  // Zero-Google-Login Instant Auto-Build (verified authoritatively against Google Sheet; optional Google token to lock ownership immediately)
  app.post('/api/houses', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateBucket(houseCreateAttempts, `ip:${ip}`, 10)) {
      res.status(429).json({
        error: 'انبعت طلبات بناء كتير خلال دقيقة. استنى شوي وجرّب مرة تانية.',
      });
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUser = idToken ? await verifyFirebaseIdToken(idToken).catch(() => null) : null;

    const body = req.body as Record<string, unknown> | undefined;
    const rawHandle = typeof body?.instagramHandle === 'string' ? body.instagramHandle.trim() : '';
    const cleanHandle = rawHandle.replace(/^@+/, '').trim();
    if (!/^[a-zA-Z0-9._]{2,40}$/.test(cleanHandle)) {
      res.status(400).json({
        error: 'اكتب يوزر إنستغرام صحيح (حروف إنكليزي وأرقام ونقطة أو _ بس).',
      });
      return;
    }

    const govId = typeof body?.governorateId === 'string' ? body.governorateId.trim() : '';
    const validHoods = VALID_GOVERNORATE_NEIGHBORHOODS[govId];
    const neighborhoodId = typeof body?.neighborhoodId === 'string' ? body.neighborhoodId.trim() : '';
    if (!validHoods || !validHoods.includes(neighborhoodId)) {
      res.status(400).json({ error: 'المحافظة أو الحي المختار غير صالح.' });
      return;
    }

    const style = typeof body?.style === 'string' ? body.style.trim() : 'damascene';
    const safeStyle = VALID_HOUSE_STYLES.has(style) ? style : 'damascene';
    const rawColor = typeof body?.accentColor === 'string' ? body.accentColor.trim() : '#e2a84b';
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#e2a84b';
    const floors = Math.max(1, Math.min(4, Math.round(Number(body?.floors) || 2)));
    const welcomeNote =
      typeof body?.welcomeNote === 'string' ? body.welcomeNote.trim().slice(0, 200) : '';

    try {
      // Authoritative check against the Google Sheet followers & comments list (Column A)
      const sheetRes = await verifyHandleInSheet(cleanHandle);
      if (!sheetRes.found) {
        res.status(403).json({
          error: `عذراً، الحساب (@${cleanHandle}) لسا مو موجود بقائمة معلّقين @Syria3d.sy. علّق على أي ريل وارجع جرّب!`,
        });
        return;
      }

      const accessToken = await getGcpAccessToken();
      const handleHash = getHandleHash(cleanHandle);
      const docId = `house_${handleHash}`;
      const formattedHandle = `@${cleanHandle}`;

      if (verifiedUser) {
        const isAdminCaller = verifiedUser.emailVerified && verifiedUser.email === ADMIN_EMAIL;
        if (!isAdminCaller) {
          const existingCount = await countUserHouses(accessToken, verifiedUser.uid);
          if (existingCount >= 3) {
            res.status(429).json({
              error: 'وصلت للحد الأقصى (3 بيوت لكل حساب Google).',
            });
            return;
          }
        }
      }

      // Compute collision-free plotIndex inside the chosen neighborhood
      const hoodHouses = await fetchNeighborhoodHousesChunk(neighborhoodId);
      const usedPlots = new Set(hoodHouses.map((h) => h.plotIndex));
      let plotIndex = Math.max(0, Math.min(5000, Math.round(Number(body?.plotIndex) || 0)));
      while (usedPlots.has(plotIndex) && plotIndex < 5000) plotIndex++;

      const ownerUid = verifiedUser ? verifiedUser.uid : `handle_${handleHash}`;
      const claimToken = verifiedUser ? undefined : crypto.randomBytes(24).toString('hex');
      const nowIso = new Date().toISOString();

      const fields: Record<string, unknown> = {
        ownerUid: { stringValue: ownerUid },
        instagramHandle: { stringValue: formattedHandle },
        governorateId: { stringValue: govId },
        neighborhoodId: { stringValue: neighborhoodId },
        style: { stringValue: safeStyle },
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

      const createUrl = `${firestoreBaseDocsUrl()}/houses?documentId=${encodeURIComponent(docId)}`;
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
        const existingHouse = await getHouseByIdRest(accessToken, docId).catch(() => null);
        res.status(409).json({
          error: `بيتك (${formattedHandle}) مبني وجاهز بالفعل! فيك تطير عليه مباشرة من «دوّر ع بيتك».`,
          existingHouse,
        });
        return;
      }

      if (!createRes.ok) {
        const errBody = await createRes.text().catch(() => '');
        console.error('Firestore REST house create error:', createRes.status, errBody);
        res.status(502).json({
          error: 'تعذر حفظ البيت هلق، جرّب مرة تانية بعد لحظة.',
        });
        return;
      }

      // Store cryptographic claim hash in private server-only houseClaims/{docId} (default-deny in firestore.rules)
      let issuedClaimToken = claimToken;
      if (claimToken) {
        const claimHash = crypto.createHash('sha256').update(claimToken).digest('hex');
        try {
          const claimWriteRes = await fetch(`${firestoreBaseDocsUrl()}/houseClaims/${encodeURIComponent(docId)}`, {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              fields: {
                tokenHash: { stringValue: claimHash },
                createdAt: { timestampValue: nowIso },
              },
            }),
            signal: AbortSignal.timeout(8000),
          });
          if (!claimWriteRes.ok) {
            issuedClaimToken = undefined;
          }
        } catch {
          issuedClaimToken = undefined;
        }
      }

      invalidateHouseCaches(neighborhoodId);
      // Drop +3 soldiers for the user's governorate in today's live battle!
      void addBattleSoldiersRest(accessToken, govId, 3, formattedHandle, 'house').catch(() => {});

      const createdHouse: ServerHouseRecord = {
        id: docId,
        ownerUid,
        instagramHandle: formattedHandle,
        governorateId: govId,
        neighborhoodId,
        style: safeStyle,
        accentColor,
        floors,
        plotIndex,
        welcomeNote: welcomeNote || undefined,
        followerConfirmed: true,
        isPublic: true,
      };
      res.status(201).json({ id: docId, house: createdHouse, claimToken: issuedClaimToken });
    } catch (err) {
      console.error('Server house creation failed:', err);
      res.status(502).json({
        error: 'ما قدرنا نكمل بناء البيت هلق، جرّب بعد شوي.',
      });
    }
  });

  // Optional House Protection: bind an unclaimed username-only house to the owner's Google Account using the cryptographic claimToken
  app.post('/api/houses/:id/protect', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateBucket(protectIpAttempts, ip, 12)) {
      res.status(429).json({ error: 'محاولات كتيرة خلال دقيقة، استنى شوي وجرّب مرة تانية.' });
      return;
    }

    const houseId = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(houseId)) {
      res.status(400).json({ error: 'معرّف البيت غير صالح.' });
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUser = await verifyFirebaseIdToken(idToken).catch(() => null);
    if (!verifiedUser) {
      res.status(401).json({ error: 'سجّل الدخول بحساب Google لتقدر تحمي بيتك.' });
      return;
    }

    const body = req.body as { claimToken?: unknown } | undefined;
    const rawClaimToken = typeof body?.claimToken === 'string' ? body.claimToken.trim() : '';
    if (!/^[a-f0-9]{48}$/.test(rawClaimToken)) {
      res.status(403).json({
        error: 'حماية البيت متاحة فقط من نفس الجهاز اللي انبنى منه البيت أول مرة.',
      });
      return;
    }

    try {
      const accessToken = await getGcpAccessToken();
      const existing = await getHouseByIdRest(accessToken, houseId);
      if (!existing) {
        res.status(404).json({ error: 'البيت مو موجود.' });
        return;
      }
      if (!existing.ownerUid.startsWith('handle_')) {
        if (existing.ownerUid === verifiedUser.uid) {
          res.json({ ok: true, ownerUid: verifiedUser.uid, alreadyProtected: true });
          return;
        }
        res.status(409).json({ error: 'هاد البيت محمي مسبقاً بحساب Google تاني.' });
        return;
      }

      const isAdminCaller = verifiedUser.emailVerified && verifiedUser.email === ADMIN_EMAIL;
      if (!isAdminCaller) {
        const existingCount = await countUserHouses(accessToken, verifiedUser.uid);
        if (existingCount >= 3) {
          res.status(429).json({ error: 'وصلت للحد الأقصى (3 بيوت محمية لكل حساب Google).' });
          return;
        }
      }

      const claimRes = await fetch(`${firestoreBaseDocsUrl()}/houseClaims/${encodeURIComponent(houseId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!claimRes.ok) {
        res.status(403).json({ error: 'رمز حماية البيت غير متوفر أو تم استخدامه مسبقاً.' });
        return;
      }
      const claimDoc = (await claimRes.json()) as { fields?: Record<string, FsVal> };
      const expectedHash = String(claimDoc.fields?.tokenHash?.stringValue || '');
      const suppliedHash = crypto.createHash('sha256').update(rawClaimToken).digest('hex');
      const expectedBuf = Buffer.from(expectedHash, 'utf8');
      const suppliedBuf = Buffer.from(suppliedHash, 'utf8');
      if (
        expectedBuf.length !== suppliedBuf.length ||
        !crypto.timingSafeEqual(expectedBuf, suppliedBuf)
      ) {
        res.status(403).json({ error: 'رمز التحقق غير مطابق لهذا البيت.' });
        return;
      }

      const patchUrl = `${firestoreBaseDocsUrl()}/houses/${encodeURIComponent(houseId)}?updateMask.fieldPaths=ownerUid&updateMask.fieldPaths=updatedAt`;
      const patchRes = await fetch(patchUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            ownerUid: { stringValue: verifiedUser.uid },
            updatedAt: { timestampValue: new Date().toISOString() },
          },
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!patchRes.ok) {
        res.status(502).json({ error: 'تعذر ربط حماية البيت حالياً.' });
        return;
      }
      void fetch(`${firestoreBaseDocsUrl()}/houseClaims/${encodeURIComponent(houseId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8000),
      }).catch(() => {});

      invalidateHouseCaches(existing.neighborhoodId);
      res.json({ ok: true, ownerUid: verifiedUser.uid });
    } catch (err) {
      console.error('Protect house error:', err);
      res.status(502).json({ error: 'تعذر حماية البيت حالياً.' });
    }
  });

  // Live Governorates Battle Rally Drop (no Google login required; rate-limited per IP + visitor)
  app.post('/api/battle/rally', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateBucket(rallyIpAttempts, ip, 6)) {
      res.status(429).json({
        error: 'يا بطل، وصلت للحد الأقصى بالدقيقة! استنى شوي وكمل دعم محافظتك.',
        retryAfterSec: 20,
      });
      return;
    }

    const body = req.body as {
      governorateId?: unknown;
      actorName?: unknown;
      visitorId?: unknown;
    } | undefined;
    const govId = typeof body?.governorateId === 'string' ? body.governorateId.trim() : '';
    if (!VALID_GOVERNORATE_SET.has(govId)) {
      res.status(400).json({ error: 'المحافظة المختارة غير صالحة.' });
      return;
    }

    const visitorKey =
      typeof body?.visitorId === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(body.visitorId)
        ? body.visitorId
        : ip;
    const cooldownKey = `${ip}:${visitorKey}`;
    const now = Date.now();
    const lastAt = rallyCooldowns.get(cooldownKey) || 0;
    const cooldownMs = 15 * 1000;
    if (now - lastAt < cooldownMs) {
      const waitSec = Math.ceil((cooldownMs - (now - lastAt)) / 1000);
      res.status(429).json({
        error: `يعطيك العافية! استنى ${waitSec} ثانية لتنزل جندي جديد لمحافظتك.`,
        retryAfterSec: waitSec,
      });
      return;
    }
    if (rallyCooldowns.size > 5000) rallyCooldowns.clear();
    rallyCooldowns.set(cooldownKey, now);

    const rawActor = typeof body?.actorName === 'string' ? body.actorName.trim().slice(0, 40) : '';
    const actor = rawActor || 'مؤيد سوري';

    try {
      const accessToken = await getGcpAccessToken();
      const round = await addBattleSoldiersRest(accessToken, govId, 1, actor, 'rally');
      res.json({ ok: true, round });
    } catch (err) {
      console.error('Battle rally error:', err);
      res.status(502).json({ error: 'ما قدرنا ننزّل الجندي هلق، جرّب مرة تانية.' });
    }
  });

  // Admin-only Batch Comment Sync: paste handles / governorates from Google Sheet / @Syria3d.sy Reels to auto-build houses & drop soldiers!
  app.post('/api/admin/sync-comments', async (req, res) => {
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUser = await verifyFirebaseIdToken(idToken).catch(() => null);
    if (!verifiedUser || !verifiedUser.emailVerified || verifiedUser.email !== ADMIN_EMAIL) {
      res.status(403).json({ error: 'هذا الإجراء مخصّص لحساب الأدمن فقط.' });
      return;
    }

    const body = req.body as {
      entries?: Array<{ handle?: string; governorateId?: string }>;
      defaultGovId?: string;
      dropBattleOnly?: boolean;
    } | undefined;
    const entries = Array.isArray(body?.entries) ? body.entries.slice(0, 50) : [];
    const defaultGovId =
      typeof body?.defaultGovId === 'string' && VALID_GOVERNORATE_SET.has(body.defaultGovId)
        ? body.defaultGovId
        : 'damascus';
    const dropBattleOnly = Boolean(body?.dropBattleOnly);

    if (entries.length === 0) {
      res.status(400).json({ error: 'أضف اسماً واحداً على الأقل للمزامنة.' });
      return;
    }

    try {
      const accessToken = await getGcpAccessToken();
      let created = 0;
      let skipped = 0;
      const pointsByGov: Record<string, { points: number; lastActor: string }> = {};

      for (const item of entries) {
        const clean = String(item?.handle || '').trim().replace(/^@+/, '').slice(0, 40);
        if (!/^[a-zA-Z0-9._]{2,40}$/.test(clean)) {
          skipped++;
          continue;
        }
        const govId =
          item?.governorateId && VALID_GOVERNORATE_SET.has(item.governorateId)
            ? item.governorateId
            : defaultGovId;
        const formattedHandle = `@${clean}`;
        const handleHash = getHandleHash(clean);
        const docId = `house_${handleHash}`;

        if (!dropBattleOnly) {
          const hoods = VALID_GOVERNORATE_NEIGHBORHOODS[govId];
          const hoodIdx = parseInt(handleHash.slice(0, 4), 16) % hoods.length;
          const neighborhoodId = hoods[hoodIdx];
          const hoodHouses = await fetchNeighborhoodHousesChunk(neighborhoodId);
          const usedPlots = new Set(hoodHouses.map((h) => h.plotIndex));
          let plotIndex = 0;
          while (usedPlots.has(plotIndex) && plotIndex < 5000) plotIndex++;

          const accentColor = HOUSE_COLOR_PALETTE[parseInt(handleHash.slice(4, 6), 16) % HOUSE_COLOR_PALETTE.length];
          const styles = ['damascene', 'aleppine', 'coastal', 'modern'];
          const style = styles[parseInt(handleHash.slice(6, 8), 16) % styles.length];
          const nowIso = new Date().toISOString();

          const createRes = await fetch(
            `${firestoreBaseDocsUrl()}/houses?documentId=${encodeURIComponent(docId)}`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                fields: {
                  ownerUid: { stringValue: `handle_${handleHash}` },
                  instagramHandle: { stringValue: formattedHandle },
                  governorateId: { stringValue: govId },
                  neighborhoodId: { stringValue: neighborhoodId },
                  style: { stringValue: style },
                  accentColor: { stringValue: accentColor },
                  floors: { integerValue: '2' },
                  plotIndex: { integerValue: String(plotIndex) },
                  followerConfirmed: { booleanValue: true },
                  isPublic: { booleanValue: true },
                  createdAt: { timestampValue: nowIso },
                  updatedAt: { timestampValue: nowIso },
                },
              }),
              signal: AbortSignal.timeout(10000),
            },
          );

          if (createRes.ok) {
            created++;
            invalidateHouseCaches(neighborhoodId);
          } else {
            skipped++;
          }
        }

        if (!pointsByGov[govId]) {
          pointsByGov[govId] = { points: 0, lastActor: formattedHandle };
        }
        pointsByGov[govId].points += dropBattleOnly ? 1 : 3;
        pointsByGov[govId].lastActor = formattedHandle;
      }

      let latestRound: BattleRoundState | null = null;
      let soldiersAdded = 0;
      for (const [govId, info] of Object.entries(pointsByGov)) {
        soldiersAdded += info.points;
        latestRound = await addBattleSoldiersRest(
          accessToken,
          govId,
          info.points,
          info.lastActor,
          'comment',
        );
      }

      res.json({ ok: true, created, skipped, soldiersAdded, round: latestRound });
    } catch (err) {
      console.error('Admin sync-comments error:', err);
      res.status(502).json({ error: 'تعذر إتمام مزامنة التعليقات حالياً.' });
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
