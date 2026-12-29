import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  getDocFromServer,
  collection,
  query,
  where,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  increment,
  serverTimestamp,
  type Firestore,
  type QueryDocumentSnapshot,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  DEFAULT_SITE_CONFIG,
  GOVERNORATES,
  type AdStatsRecord,
  type AdTrackMetric,
  type BusinessCategory,
  type BusinessOrderRecord,
  type BusinessRecord,
  type GovernorateId,
  type HouseRecord,
  type HouseStyle,
  type SiteConfig,
  type TimeOfDay,
  type VipUpgradeId,
} from '../data/syriaData';

export const ADMIN_EMAIL = 'sereina1211@gmail.com';

const app = initializeApp(firebaseConfig);

function createCachedFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createCachedFirestore();
export const auth = getAuth(app);

export function isAdminUser(user: User | null): boolean {
  return Boolean(user?.email && user.email.toLowerCase() === ADMIN_EMAIL);
}

export function getVisitorId(): string {
  const key = 'syria3d_visitor_uid';
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_\-]+$/.test(existing)) return existing;
    const created = `visitor_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`.replace(
      /[^a-zA-Z0-9_\-]/g,
      '',
    );
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `visitor_${Date.now()}`;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || getVisitorId(),
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export function subscribeAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogleAdmin(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function parseSiteConfigData(d: DocumentData): SiteConfig {
  return {
    siteTitle: String(d.siteTitle || DEFAULT_SITE_CONFIG.siteTitle),
    mapBannerText: String(d.mapBannerText || DEFAULT_SITE_CONFIG.mapBannerText),
    announcementText: d.announcementText ? String(d.announcementText) : '',
    officialInstagram: String(d.officialInstagram || DEFAULT_SITE_CONFIG.officialInstagram),
    adContactWhatsapp: String(d.adContactWhatsapp || DEFAULT_SITE_CONFIG.adContactWhatsapp),
    adPackagePriceUsd: Number(d.adPackagePriceUsd || DEFAULT_SITE_CONFIG.adPackagePriceUsd),
    defaultTimeOfDay: (d.defaultTimeOfDay as TimeOfDay) || 'day',
    hiddenSeedIds: Array.isArray(d.hiddenSeedIds) ? d.hiddenSeedIds.map(String) : [],
    governorateSubtitles:
      d.governorateSubtitles && typeof d.governorateSubtitles === 'object'
        ? (d.governorateSubtitles as Partial<Record<GovernorateId, string>>)
        : {},
    neighborhoodNames:
      d.neighborhoodNames && typeof d.neighborhoodNames === 'object'
        ? (d.neighborhoodNames as Record<string, string>)
        : {},
  };
}

export function subscribeSiteConfig(onData: (config: SiteConfig) => void): Unsubscribe {
  const ref = doc(db, 'siteConfig', 'main');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_SITE_CONFIG);
        return;
      }
      onData(parseSiteConfigData(snap.data()));
    },
    (err) => {
      console.warn('Site config read fallback:', err);
      onData(DEFAULT_SITE_CONFIG);
    },
  );
}

const VALID_GOV_IDS = new Set<string>(GOVERNORATES.map((g) => g.id));
const VALID_HOOD_IDS = new Set<string>(
  GOVERNORATES.flatMap((g) => g.neighborhoods.map((n) => n.id)),
);

export async function saveSiteConfig(config: SiteConfig): Promise<void> {
  const path = 'siteConfig/main';
  const cleanHidden = config.hiddenSeedIds
    .map((id) => String(id).trim())
    .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
    .slice(0, 10);
  const cleanHoodNames: Record<string, string> = {};
  for (const [k, v] of Object.entries(config.neighborhoodNames || {})) {
    const trimmed = String(v || '').trim().slice(0, 80);
    if (trimmed && VALID_HOOD_IDS.has(k)) {
      cleanHoodNames[k] = trimmed;
    }
  }
  const cleanGovSubtitles: Partial<Record<GovernorateId, string>> = {};
  for (const [k, v] of Object.entries(config.governorateSubtitles || {})) {
    const trimmed = String(v || '').trim().slice(0, 200);
    if (trimmed && VALID_GOV_IDS.has(k)) {
      cleanGovSubtitles[k as GovernorateId] = trimmed;
    }
  }
  const payload = {
    siteTitle: config.siteTitle.trim().slice(0, 60) || DEFAULT_SITE_CONFIG.siteTitle,
    mapBannerText: config.mapBannerText.trim().slice(0, 200) || DEFAULT_SITE_CONFIG.mapBannerText,
    announcementText: (config.announcementText || '').trim().slice(0, 250),
    officialInstagram: config.officialInstagram.trim().slice(0, 80) || DEFAULT_SITE_CONFIG.officialInstagram,
    adContactWhatsapp: config.adContactWhatsapp.trim().slice(0, 40) || DEFAULT_SITE_CONFIG.adContactWhatsapp,
    adPackagePriceUsd: Math.max(1, Math.min(10000, Math.round(config.adPackagePriceUsd || 25))),
    defaultTimeOfDay: config.defaultTimeOfDay,
    hiddenSeedIds: cleanHidden,
    governorateSubtitles: cleanGovSubtitles,
    neighborhoodNames: cleanHoodNames,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'siteConfig', 'main'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapHouseDoc(d: QueryDocumentSnapshot<DocumentData>): HouseRecord {
  const data = d.data();
  return {
    id: d.id,
    ownerUid: String(data.ownerUid || ''),
    instagramHandle: String(data.instagramHandle || ''),
    governorateId: data.governorateId as GovernorateId,
    neighborhoodId: String(data.neighborhoodId || ''),
    style: (data.style as HouseStyle) || 'damascene',
    accentColor: String(data.accentColor || '#e2a84b'),
    floors: Number(data.floors || 1),
    plotIndex: Number(data.plotIndex || 0),
    welcomeNote: data.welcomeNote ? String(data.welcomeNote) : undefined,
    vipUpgrades: Array.isArray(data.vipUpgrades)
      ? (data.vipUpgrades.filter((v): v is VipUpgradeId =>
          ['goldenGlow', 'pool', 'vipCar', 'garden'].includes(String(v)),
        ) as VipUpgradeId[])
      : undefined,
    followerConfirmed: Boolean(data.followerConfirmed),
    isPublic: Boolean(data.isPublic),
  };
}

export function subscribePublicHouses(
  onData: (houses: HouseRecord[]) => void,
  onErr: (error: Error) => void,
): Unsubscribe {
  const path = 'houses';
  const q = query(collection(db, path), where('isPublic', '==', true));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map(mapHouseDoc));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onErr(wrapped as Error);
      }
    },
  );
}

function mapBusinessDoc(d: QueryDocumentSnapshot<DocumentData>): BusinessRecord {
  const data = d.data();
  return {
    id: d.id,
    ownerUid: String(data.ownerUid || ''),
    name: String(data.name || ''),
    category: (data.category as BusinessCategory) || 'restaurant',
    governorateId: data.governorateId as GovernorateId,
    neighborhoodId: String(data.neighborhoodId || ''),
    instagramHandle: String(data.instagramHandle || ''),
    whatsapp: String(data.whatsapp || ''),
    description: String(data.description || ''),
    logoDataUrl: data.logoDataUrl ? String(data.logoDataUrl) : undefined,
    photoDataUrl: data.photoDataUrl ? String(data.photoDataUrl) : undefined,
    accentColor: String(data.accentColor || '#d97706'),
    plotIndex: Number(data.plotIndex || 0),
    planAmountUsd: Number(data.planAmountUsd || 25),
    isActive: Boolean(data.isActive),
    isPublic: Boolean(data.isPublic),
  };
}

export function subscribePublicBusinesses(
  onData: (businesses: BusinessRecord[]) => void,
  onErr: (error: Error) => void,
): Unsubscribe {
  const path = 'businesses';
  const q = query(collection(db, path), where('isPublic', '==', true));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map(mapBusinessDoc));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onErr(wrapped as Error);
      }
    },
  );
}

export function subscribeBusinessOrders(
  onData: (orders: BusinessOrderRecord[]) => void,
  onErr: (error: Error) => void,
): Unsubscribe {
  const path = 'businessOrders';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list: BusinessOrderRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          businessId: String(data.businessId || d.id),
          ownerUid: String(data.ownerUid || ''),
          contactPhone: String(data.contactPhone || ''),
          amountUsd: Number(data.amountUsd || 25),
          paymentMethod: (data.paymentMethod as 'card' | 'shamcash' | 'zaincash') || 'card',
          cardLast4: data.cardLast4 ? String(data.cardLast4) : undefined,
          status: 'paid',
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onErr(wrapped as Error);
      }
    },
  );
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

function sanitizeHexColor(raw: string | undefined, fallback: string): string {
  const trimmed = (raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

export async function createFollowerHouse(input: {
  instagramHandle: string;
  governorateId: GovernorateId;
  neighborhoodId: string;
  style: HouseStyle;
  accentColor: string;
  floors: number;
  plotIndex: number;
  welcomeNote?: string;
}): Promise<string> {
  let currentUser = auth.currentUser;
  if (!currentUser) {
    currentUser = await signInWithGoogleAdmin();
  }
  const cleanHandle = input.instagramHandle.trim().replace(/^@+/, '').slice(0, 40);
  if (!/^[a-zA-Z0-9._]{2,40}$/.test(cleanHandle)) {
    throw new Error('يرجى كتابة اسم حساب إنستغرام صحيح (أحرف إنجليزية، أرقام، نقطة أو _ فقط).');
  }

  const idToken = await currentUser.getIdToken();
  const res = await fetch('/api/houses', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      instagramHandle: `@${cleanHandle}`,
      governorateId: input.governorateId,
      neighborhoodId: input.neighborhoodId,
      style: input.style,
      accentColor: sanitizeHexColor(input.accentColor, '#e2a84b'),
      floors: Math.max(1, Math.min(4, Math.round(input.floors))),
      plotIndex: Math.max(0, Math.min(5000, Math.round(input.plotIndex))),
      welcomeNote: input.welcomeNote ? input.welcomeNote.trim().slice(0, 200) : '',
    }),
  });

  let data: { id?: string; error?: string } = {};
  try {
    data = (await res.json()) as { id?: string; error?: string };
  } catch {
    throw new Error('تعذر حفظ البيت في الخادم، يرجى المحاولة مرة أخرى.');
  }

  if (!res.ok || !data.id) {
    throw new Error(
      data.error ||
        `عذراً، تعذر بناء البيت للحساب (@${cleanHandle}). تأكد من أنك متابع ومعلّق في @Syria3d.sy ثم حاول مجدداً.`,
    );
  }

  return data.id;
}

export async function updateHouseAdmin(
  id: string,
  updates: {
    instagramHandle: string;
    governorateId: GovernorateId;
    neighborhoodId: string;
    style: HouseStyle;
    accentColor: string;
    floors: number;
    welcomeNote?: string;
    vipUpgrades?: VipUpgradeId[];
  },
): Promise<void> {
  const path = `houses/${id}`;
  const cleanHandle = updates.instagramHandle.trim().replace(/^@+/, '').slice(0, 40);
  const formattedHandle = `@${cleanHandle}`;
  const validUpgrades = Array.from(
    new Set(
      (updates.vipUpgrades || []).filter((u): u is VipUpgradeId =>
        ['goldenGlow', 'pool', 'vipCar', 'garden'].includes(u),
      ),
    ),
  );
  const payload: Record<string, unknown> = {
    instagramHandle: formattedHandle,
    governorateId: updates.governorateId,
    neighborhoodId: updates.neighborhoodId,
    style: updates.style,
    accentColor: sanitizeHexColor(updates.accentColor, '#e2a84b'),
    floors: Math.max(1, Math.min(10, Math.round(updates.floors))),
    welcomeNote: updates.welcomeNote ? updates.welcomeNote.trim().slice(0, 200) : '',
    vipUpgrades: validUpgrades,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'houses', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createCommercialBusinessWithOrder(input: {
  name: string;
  category: BusinessCategory;
  governorateId: GovernorateId;
  neighborhoodId: string;
  instagramHandle: string;
  whatsapp: string;
  description: string;
  logoDataUrl?: string;
  photoDataUrl?: string;
  accentColor: string;
  plotIndex: number;
  planAmountUsd?: number;
  paymentMethod: 'card' | 'shamcash' | 'zaincash';
  cardLast4?: string;
}): Promise<string> {
  const adminUid = auth.currentUser?.uid || getVisitorId();
  const bizId = makeDocId('biz');
  const cleanHandle = input.instagramHandle.trim().slice(0, 60);
  const formattedHandle = cleanHandle ? (cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`) : '@syria.biz';
  const amount = Math.max(1, Math.min(10000, Math.round(input.planAmountUsd || 25)));

  const bizPayload: Record<string, unknown> = {
    ownerUid: adminUid,
    name: input.name.trim().slice(0, 80),
    category: input.category,
    governorateId: input.governorateId,
    neighborhoodId: input.neighborhoodId,
    instagramHandle: formattedHandle,
    whatsapp: input.whatsapp.trim().slice(0, 32),
    description: input.description.trim().slice(0, 400),
    accentColor: sanitizeHexColor(input.accentColor, '#d97706'),
    plotIndex: Math.max(0, Math.min(5000, Math.round(input.plotIndex))),
    planAmountUsd: amount,
    isActive: true,
    isPublic: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.logoDataUrl) {
    bizPayload.logoDataUrl = input.logoDataUrl.slice(0, 180000);
  }
  if (input.photoDataUrl) {
    bizPayload.photoDataUrl = input.photoDataUrl.slice(0, 280000);
  }

  const orderPayload: Record<string, unknown> = {
    businessId: bizId,
    ownerUid: adminUid,
    contactPhone: input.whatsapp.trim().slice(0, 60),
    amountUsd: amount,
    paymentMethod: input.paymentMethod,
    status: 'paid',
    createdAt: serverTimestamp(),
  };

  const cleanCardLast4 = (input.cardLast4 || '').replace(/[^0-9]/g, '').slice(-4);
  if (/^[0-9]{4}$/.test(cleanCardLast4)) {
    orderPayload.cardLast4 = cleanCardLast4;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'businesses', bizId), bizPayload);
  batch.set(doc(db, 'businessOrders', bizId), orderPayload);
  batch.set(doc(db, 'adStats', bizId), {
    businessId: bizId,
    viewsCount: 0,
    entriesCount: 0,
    whatsappClicks: 0,
    instagramClicks: 0,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return bizId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${bizId}`);
  }
}

export async function updateBusinessAdmin(
  id: string,
  updates: {
    name: string;
    category: BusinessCategory;
    governorateId: GovernorateId;
    neighborhoodId: string;
    instagramHandle: string;
    whatsapp: string;
    description: string;
    accentColor: string;
    logoDataUrl?: string;
    photoDataUrl?: string;
  },
): Promise<void> {
  const path = `businesses/${id}`;
  const cleanHandle = updates.instagramHandle.trim().slice(0, 60);
  const formattedHandle = cleanHandle ? (cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`) : '@syria.biz';
  const payload: Record<string, unknown> = {
    name: updates.name.trim().slice(0, 80),
    category: updates.category,
    governorateId: updates.governorateId,
    neighborhoodId: updates.neighborhoodId,
    instagramHandle: formattedHandle,
    whatsapp: updates.whatsapp.trim().slice(0, 32),
    description: updates.description.trim().slice(0, 400),
    accentColor: sanitizeHexColor(updates.accentColor, '#d97706'),
    updatedAt: serverTimestamp(),
  };
  if (updates.logoDataUrl) {
    payload.logoDataUrl = updates.logoDataUrl.slice(0, 180000);
  }
  if (updates.photoDataUrl) {
    payload.photoDataUrl = updates.photoDataUrl.slice(0, 280000);
  }

  try {
    await updateDoc(doc(db, 'businesses', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHouseOrBusiness(kind: 'house' | 'business', id: string): Promise<void> {
  const collectionName = kind === 'house' ? 'houses' : 'businesses';
  try {
    await deleteDoc(doc(db, collectionName, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${id}`);
  }
}

const adTrackDebounce = new Map<string, number>();

export async function trackBusinessAdEvent(businessId: string, metric: AdTrackMetric): Promise<void> {
  if (!auth.currentUser) return;
  const safeId = businessId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;

  const key = `${safeId}:${metric}`;
  const now = Date.now();
  const minInterval = metric === 'view' ? 3500 : 1200;
  const lastAt = adTrackDebounce.get(key) || 0;
  if (now - lastAt < minInterval) return;
  adTrackDebounce.set(key, now);

  const fieldMap: Record<AdTrackMetric, 'viewsCount' | 'entriesCount' | 'whatsappClicks' | 'instagramClicks'> = {
    view: 'viewsCount',
    enter3d: 'entriesCount',
    whatsapp: 'whatsappClicks',
    instagram: 'instagramClicks',
  };
  const field = fieldMap[metric];
  const statRef = doc(db, 'adStats', safeId);

  try {
    await updateDoc(statRef, {
      [field]: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err: unknown) {
    console.warn('Ad stat update skipped:', err);
  }
}

export function subscribeSingleAdStat(
  businessId: string,
  onData: (stat: AdStatsRecord) => void,
): Unsubscribe {
  const safeId = businessId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const empty: AdStatsRecord = {
    businessId: safeId,
    viewsCount: 0,
    entriesCount: 0,
    whatsappClicks: 0,
    instagramClicks: 0,
  };
  if (!safeId) {
    onData(empty);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'adStats', safeId),
    (snap) => {
      if (!snap.exists()) {
        onData(empty);
        return;
      }
      const d = snap.data();
      onData({
        businessId: safeId,
        viewsCount: Number(d.viewsCount || 0),
        entriesCount: Number(d.entriesCount || 0),
        whatsappClicks: Number(d.whatsappClicks || 0),
        instagramClicks: Number(d.instagramClicks || 0),
      });
    },
    () => {
      onData(empty);
    },
  );
}

export function subscribeAllAdStats(
  onData: (statsMap: Record<string, AdStatsRecord>) => void,
  onErr: (error: Error) => void,
): Unsubscribe {
  const path = 'adStats';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const map: Record<string, AdStatsRecord> = {};
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const bid = String(data.businessId || d.id);
        map[bid] = {
          businessId: bid,
          viewsCount: Number(data.viewsCount || 0),
          entriesCount: Number(data.entriesCount || 0),
          whatsappClicks: Number(data.whatsappClicks || 0),
          instagramClicks: Number(data.instagramClicks || 0),
        };
      });
      onData(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onErr(wrapped as Error);
      }
    },
  );
}

export async function resetBusinessAdStats(businessId: string): Promise<void> {
  const safeId = businessId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const path = `adStats/${safeId}`;
  try {
    await setDoc(doc(db, 'adStats', safeId), {
      businessId: safeId,
      viewsCount: 0,
      entriesCount: 0,
      whatsappClicks: 0,
      instagramClicks: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface HouseSalamSummary {
  count: number;
  hasSaidSalam: boolean;
}

export function subscribeHouseSalams(
  houseId: string,
  currentUid: string | null,
  onData: (summary: HouseSalamSummary) => void,
): Unsubscribe {
  const safeId = houseId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const empty: HouseSalamSummary = { count: 0, hasSaidSalam: false };
  if (!safeId) {
    onData(empty);
    return () => {};
  }
  const colRef = collection(db, 'houseInteractions', safeId, 'salams');
  return onSnapshot(
    colRef,
    (snap) => {
      onData({
        count: snap.size,
        hasSaidSalam: Boolean(currentUid && snap.docs.some((d) => d.id === currentUid)),
      });
    },
    () => {
      onData(empty);
    },
  );
}

export async function toggleHouseSalam(houseId: string): Promise<{ saidSalam: boolean; uid: string }> {
  const safeId = houseId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) {
    throw new Error('معرّف البيت غير صالح');
  }
  let currentUser = auth.currentUser;
  if (!currentUser) {
    currentUser = await signInWithGoogleAdmin();
  }
  const uid = currentUser.uid;
  const salamRef = doc(db, 'houseInteractions', safeId, 'salams', uid);
  const path = `houseInteractions/${safeId}/salams/${uid}`;
  try {
    const existing = await getDoc(salamRef);
    if (existing.exists()) {
      await deleteDoc(salamRef);
      return { saidSalam: false, uid };
    }
    await setDoc(salamRef, {
      houseId: safeId,
      userId: uid,
      createdAt: serverTimestamp(),
    });
    return { saidSalam: true, uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface BattleVotesSummary {
  counts: Partial<Record<GovernorateId, number>>;
  userVotedGovId: GovernorateId | null;
}

export function subscribeBattleVotes(
  roundId: string,
  currentUid: string | null,
  onData: (summary: BattleVotesSummary) => void,
): Unsubscribe {
  const safeRound = roundId.trim();
  const empty: BattleVotesSummary = { counts: {}, userVotedGovId: null };
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(safeRound)) {
    onData(empty);
    return () => {};
  }
  const colRef = collection(db, 'battleVotes', safeRound, 'votes');
  return onSnapshot(
    colRef,
    (snap) => {
      const counts: Partial<Record<GovernorateId, number>> = {};
      let userVotedGovId: GovernorateId | null = null;
      snap.docs.forEach((d) => {
        const data = d.data();
        const govId = data.governorateId as GovernorateId | undefined;
        if (govId) {
          counts[govId] = (counts[govId] || 0) + 1;
          if (currentUid && d.id === currentUid) {
            userVotedGovId = govId;
          }
        }
      });
      onData({ counts, userVotedGovId });
    },
    () => {
      onData(empty);
    },
  );
}

export async function castGovernorateBattleVote(
  roundId: string,
  governorateId: GovernorateId,
): Promise<void> {
  const safeRound = roundId.trim();
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(safeRound)) {
    throw new Error('معرّف الجولة غير صالح');
  }
  let currentUser = auth.currentUser;
  if (!currentUser) {
    currentUser = await signInWithGoogleAdmin();
  }
  const uid = currentUser.uid;
  const voteRef = doc(db, 'battleVotes', safeRound, 'votes', uid);
  const path = `battleVotes/${safeRound}/votes/${uid}`;
  try {
    await setDoc(voteRef, {
      roundId: safeRound,
      userId: uid,
      governorateId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function compressImageToDataUrl(file: File, maxDim = 320, quality = 0.68): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const webp = canvas.toDataURL('image/webp', quality);
        if (webp.startsWith('data:image/webp')) {
          resolve(webp);
          return;
        }
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('ملف الصورة غير صالح'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });
}
