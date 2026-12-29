import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Clapperboard,
  Crown,
  DoorClosed,
  DoorOpen,
  Eye,
  EyeOff,
  Footprints,
  Frame,
  HelpCircle,
  Home,
  Map as MapIcon,
  Moon,
  RotateCcw,
  Search,
  Share2,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  Sunset,
  Swords,
  Trophy,
  UserRound,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  AVATAR_OUTFIT_LABELS,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_SITE_CONFIG,
  getDamascusBattleRoundId,
  getGovernorateById,
  getMsUntilNextDamascusRound,
  getNeighborhoodById,
  GOVERNORATES,
  SEED_BUSINESSES,
  SEED_HOUSES,
  type AdStatsRecord,
  type AvatarConfig,
  type AvatarOutfit,
  type BusinessCategory,
  type BusinessOrderRecord,
  type BusinessRecord,
  type GovernorateId,
  type HouseRecord,
  type HouseStyle,
  type SiteConfig,
  type TimeOfDay,
} from './data/syriaData';
import {
  castGovernorateBattleVote,
  createCommercialBusinessWithOrder,
  createFollowerHouse,
  deleteHouseOrBusiness,
  getVisitorId,
  isAdminUser,
  resetBusinessAdStats,
  saveSiteConfig,
  subscribeAllAdStats,
  subscribeAuth,
  subscribeBattleVotes,
  subscribeBusinessOrders,
  subscribePublicBusinesses,
  subscribePublicHouses,
  subscribeSiteConfig,
  trackBusinessAdEvent,
  updateBusinessAdmin,
  updateHouseAdmin,
  type BattleVotesSummary,
} from './services/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  Syria3DViewport,
  type MiniMapLayout,
  type MiniMapMarker,
  type NearbyEntityHint,
  type PlayerPose,
  type SceneMode,
  type SelectedInteriorTarget,
} from './components/Syria3DViewport';
import { VirtualJoystick } from './components/VirtualJoystick';
import type { GovernorateBattleRow } from './components/GovernorateBattleModal';
import { soundEngine } from './utils/soundEffects';

const OnboardingModal = lazy(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal })),
);
const CommercialModal = lazy(() =>
  import('./components/CommercialModal').then((m) => ({ default: m.CommercialModal })),
);
const EntityInspectorModal = lazy(() =>
  import('./components/EntityInspectorModal').then((m) => ({ default: m.EntityInspectorModal })),
);
const DirectoryModal = lazy(() =>
  import('./components/DirectoryModal').then((m) => ({ default: m.DirectoryModal })),
);
const AdminPortalPage = lazy(() =>
  import('./components/AdminPortalPage').then((m) => ({ default: m.AdminPortalPage })),
);
const NeighborhoodMiniMap = lazy(() =>
  import('./components/NeighborhoodMiniMap').then((m) => ({ default: m.NeighborhoodMiniMap })),
);
const AvatarCustomizerModal = lazy(() =>
  import('./components/AvatarCustomizerModal').then((m) => ({ default: m.AvatarCustomizerModal })),
);
const GovernorateBattleModal = lazy(() =>
  import('./components/GovernorateBattleModal').then((m) => ({ default: m.GovernorateBattleModal })),
);
const LeaderboardModal = lazy(() =>
  import('./components/LeaderboardModal').then((m) => ({ default: m.LeaderboardModal })),
);
const ShopModal = lazy(() =>
  import('./components/ShopModal').then((m) => ({ default: m.ShopModal })),
);

const USER_HOUSE_CACHE_KEY = 'syria3d_user_house_cache';
const AVATAR_STORAGE_KEY = 'syria3d_avatar_v1';
const PRIVATE_ADMIN_PATH = '/portal-syria3d-mgmt-742';

function formatBattleCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function loadCachedAvatarConfig(): AvatarConfig {
  try {
    const raw = localStorage.getItem(AVATAR_STORAGE_KEY);
    if (!raw) return DEFAULT_AVATAR_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AvatarConfig>;
    const outfit =
      typeof parsed.outfit === 'string' && parsed.outfit in AVATAR_OUTFIT_LABELS
        ? (parsed.outfit as AvatarOutfit)
        : DEFAULT_AVATAR_CONFIG.outfit;
    const skinColor =
      typeof parsed.skinColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.skinColor)
        ? parsed.skinColor
        : DEFAULT_AVATAR_CONFIG.skinColor;
    const clothesColor =
      typeof parsed.clothesColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.clothesColor)
        ? parsed.clothesColor
        : DEFAULT_AVATAR_CONFIG.clothesColor;
    return { outfit, skinColor, clothesColor };
  } catch {
    return DEFAULT_AVATAR_CONFIG;
  }
}

interface InitialDeepLink {
  govId: GovernorateId;
  hoodId: string;
  entityId: string | null;
  kind: 'house' | 'business' | null;
}

function parseInitialDeepLink(): InitialDeepLink | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const govParam = params.get('gov');
    if (!govParam) return null;
    const gov = GOVERNORATES.find((g) => g.id === govParam);
    if (!gov) return null;
    const hoodParam = params.get('hood');
    const hood = gov.neighborhoods.find((n) => n.id === hoodParam) || gov.neighborhoods[0];
    const entityParam = params.get('entity')?.trim() || null;
    const kindParam = params.get('kind');
    const kind = kindParam === 'house' || kindParam === 'business' ? kindParam : null;
    return {
      govId: gov.id,
      hoodId: hood.id,
      entityId: entityParam,
      kind,
    };
  } catch {
    return null;
  }
}

function loadCachedUserHouse(): HouseRecord | null {
  try {
    const raw = localStorage.getItem(USER_HOUSE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HouseRecord>;
    if (
      typeof parsed.id === 'string' &&
      typeof parsed.governorateId === 'string' &&
      typeof parsed.neighborhoodId === 'string' &&
      typeof parsed.instagramHandle === 'string'
    ) {
      return {
        id: parsed.id,
        ownerUid: parsed.ownerUid || getVisitorId(),
        instagramHandle: parsed.instagramHandle,
        governorateId: parsed.governorateId as GovernorateId,
        neighborhoodId: parsed.neighborhoodId,
        style: (parsed.style as HouseStyle) || 'damascene',
        accentColor: parsed.accentColor || '#e2a84b',
        floors: Number(parsed.floors || 2),
        plotIndex: Number(parsed.plotIndex || 0),
        welcomeNote: parsed.welcomeNote,
        followerConfirmed: true,
        isPublic: true,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function isAdminPath(pathname: string): boolean {
  if (typeof window === 'undefined') return false;
  return pathname.replace(/\/+$/, '') === PRIVATE_ADMIN_PATH;
}

function MainApp() {
  const initialDeepLink = useMemo(() => parseInitialDeepLink(), []);
  const deepLinkOpenedRef = useRef(false);

  const [isAdminRoute, setIsAdminRoute] = useState(() => isAdminPath(window.location.pathname));
  const [user, setUser] = useState<User | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [dbHouses, setDbHouses] = useState<HouseRecord[]>([]);
  const [dbBusinesses, setDbBusinesses] = useState<BusinessRecord[]>([]);
  const [orders, setOrders] = useState<BusinessOrderRecord[]>([]);
  const [adStats, setAdStats] = useState<Record<string, AdStatsRecord>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // First screen is the 3D Syrian Map unless opened via a direct deep link
  const [sceneMode, setSceneMode] = useState<SceneMode>(() =>
    initialDeepLink ? 'neighborhood' : 'map',
  );
  const [activeGovId, setActiveGovId] = useState<GovernorateId>(
    () => initialDeepLink?.govId ?? 'damascus',
  );
  const [activeNeighborhoodId, setActiveNeighborhoodId] = useState<string>(
    () => initialDeepLink?.hoodId ?? 'damascus-bab-touma',
  );
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [walkMode, setWalkMode] = useState(true);
  const [interiorTarget, setInteriorTarget] = useState<SelectedInteriorTarget | null>(null);
  const [focusEntityId, setFocusEntityId] = useState<string | null>(
    () => initialDeepLink?.entityId ?? null,
  );
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [nearbyEntity, setNearbyEntity] = useState<NearbyEntityHint | null>(null);
  const [miniMapLayout, setMiniMapLayout] = useState<MiniMapLayout | null>(null);
  const [soundMuted, setSoundMuted] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [resetCameraSignal, setResetCameraSignal] = useState(0);
  const [zoomActionSignal, setZoomActionSignal] = useState<{ dir: -1 | 1; seq: number } | null>(null);
  const [jumpSignal, setJumpSignal] = useState(0);

  // Avatar & Daily Governorates Battle
  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig>(() => loadCachedAvatarConfig());
  const [battleRoundId, setBattleRoundId] = useState<string>(() => getDamascusBattleRoundId());
  const [battleMsLeft, setBattleMsLeft] = useState<number>(() => getMsUntilNextDamascusRound());
  const [battleSummary, setBattleSummary] = useState<BattleVotesSummary>({
    counts: {},
    userVotedGovId: null,
  });

  // Admin-only Reels Recording Studio
  const [reelsMode, setReelsMode] = useState(false);
  const [reelsFrameGuide, setReelsFrameGuide] = useState(true);
  const [reelsControlsHidden, setReelsControlsHidden] = useState(false);

  // Modals & cached user house
  const [showHouseForm, setShowHouseForm] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showBattleModal, setShowBattleModal] = useState(false);
  const [showShopModal, setShowShopModal] = useState(false);
  const [leaderboardState, setLeaderboardState] = useState<{
    open: boolean;
    tab: 'residents' | 'governorates' | 'howto';
  }>({ open: false, tab: 'residents' });
  const [cachedHouse, setCachedHouse] = useState<HouseRecord | null>(() => loadCachedUserHouse());
  const [showCommercialModal, setShowCommercialModal] = useState(false);
  const [directoryState, setDirectoryState] = useState<{
    open: boolean;
    tab: 'all' | 'businesses' | 'houses';
  }>({ open: false, tab: 'all' });
  const [selectedEntity, setSelectedEntity] = useState<
    | { kind: 'house'; data: HouseRecord }
    | { kind: 'business'; data: BusinessRecord }
    | null
  >(null);

  const walkJoystickRef = useRef({ forward: 0, right: 0 });
  const playerPoseRef = useRef<PlayerPose>({ x: 0, z: 0, yaw: 0, walking: false });
  const isFirebaseAdmin = isAdminUser(user) && Boolean(user?.emailVerified);
  const isAdminSessionActive = isAdminRoute && isFirebaseAdmin;
  const shouldLoadBusinesses =
    sceneMode !== 'map' || directoryState.open || isAdminRoute || showHouseForm;

  useEffect(() => {
    if (reelsMode && !isFirebaseAdmin) {
      setReelsMode(false);
      setReelsControlsHidden(false);
    }
  }, [reelsMode, isFirebaseAdmin]);

  useEffect(() => {
    if (!reelsMode || !reelsControlsHidden) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReelsControlsHidden(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reelsMode, reelsControlsHidden]);

  useEffect(() => {
    if (sceneMode !== 'map' || reelsMode) return;
    const updateClock = () => {
      setBattleMsLeft(getMsUntilNextDamascusRound());
      const currentRound = getDamascusBattleRoundId();
      setBattleRoundId((prev) => (prev === currentRound ? prev : currentRound));
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [sceneMode, reelsMode]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(isAdminPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const exitAdminPortal = useCallback(() => {
    window.history.pushState({}, '', '/');
    setIsAdminRoute(false);
    setSceneMode('map');
    setInteriorTarget(null);
  }, []);

  const handleStartReelsMode = useCallback(() => {
    if (!isFirebaseAdmin) return;
    window.history.pushState({}, '', '/');
    setIsAdminRoute(false);
    setReelsMode(true);
    setReelsFrameGuide(true);
    setReelsControlsHidden(false);
    setWalkMode(false);
    setInteriorTarget(null);
    setTopMenuOpen(false);
    setSelectedEntity(null);
    setShowAvatarModal(false);
    setShowBattleModal(false);
    setShowShopModal(false);
    setLeaderboardState((s) => ({ ...s, open: false }));
    setDirectoryState((s) => ({ ...s, open: false }));
  }, [isFirebaseAdmin]);

  const handleExitReelsToAdmin = useCallback(() => {
    setReelsMode(false);
    setReelsControlsHidden(false);
    window.history.pushState({}, '', PRIVATE_ADMIN_PATH);
    setIsAdminRoute(true);
  }, []);

  const handleAvatarChange = useCallback((next: AvatarConfig) => {
    setAvatarConfig(next);
    try {
      localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3800);
  }, []);

  useEffect(() => {
    const unsubAuth = subscribeAuth(setUser);
    const unsubCfg = subscribeSiteConfig((cfg) => {
      setSiteConfig(cfg);
      setTimeOfDay(cfg.defaultTimeOfDay);
    });
    const unsubHouses = subscribePublicHouses(
      (list) => setDbHouses(list),
      (err) => console.error(err),
    );
    return () => {
      unsubAuth();
      unsubCfg();
      unsubHouses();
    };
  }, []);

  useEffect(() => {
    const unsubBattle = subscribeBattleVotes(battleRoundId, user?.uid ?? null, setBattleSummary);
    return () => unsubBattle();
  }, [battleRoundId, user?.uid]);

  useEffect(() => {
    if (!shouldLoadBusinesses) return;
    const unsubBiz = subscribePublicBusinesses(
      (list) => setDbBusinesses(list),
      (err) => console.error(err),
    );
    return () => {
      unsubBiz();
    };
  }, [shouldLoadBusinesses]);

  useEffect(() => {
    if (!isAdminSessionActive) {
      setOrders([]);
      setAdStats({});
      return;
    }
    const unsubOrders = subscribeBusinessOrders(
      (list) => setOrders(list),
      (err) => console.error(err),
    );
    const unsubStats = subscribeAllAdStats(
      (map) => setAdStats(map),
      (err) => console.error(err),
    );
    return () => {
      unsubOrders();
      unsubStats();
    };
  }, [isAdminSessionActive]);

  const hiddenSet = useMemo(() => new Set(siteConfig.hiddenSeedIds || []), [siteConfig.hiddenSeedIds]);

  const houses = useMemo(() => {
    const base = [...SEED_HOUSES.filter((h) => !hiddenSet.has(h.id)), ...dbHouses];
    if (cachedHouse && !base.some((h) => h.id === cachedHouse.id)) {
      base.push(cachedHouse);
    }
    return base;
  }, [dbHouses, hiddenSet, cachedHouse]);
  const businesses = useMemo(
    () => [...SEED_BUSINESSES.filter((b) => !hiddenSet.has(b.id)), ...dbBusinesses],
    [dbBusinesses, hiddenSet],
  );

  const battleStandings = useMemo<GovernorateBattleRow[]>(() => {
    const houseCounts: Partial<Record<GovernorateId, number>> = {};
    for (const h of houses) {
      houseCounts[h.governorateId] = (houseCounts[h.governorateId] || 0) + 1;
    }
    return GOVERNORATES.map((g) => {
      const housesCount = houseCounts[g.id] || 0;
      const rallyVotes = battleSummary.counts[g.id] || 0;
      return {
        govId: g.id,
        name: g.name,
        accentColor: g.accentColor,
        housesCount,
        rallyVotes,
        totalScore: housesCount * 3 + rallyVotes,
      };
    }).sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.housesCount !== a.housesCount) return b.housesCount - a.housesCount;
      return a.name.localeCompare(b.name, 'ar');
    });
  }, [houses, battleSummary.counts]);

  const leadingGovRow = battleStandings[0]?.totalScore > 0 ? battleStandings[0] : null;
  const leadingGovId: GovernorateId | null = leadingGovRow ? leadingGovRow.govId : null;

  const activeGov = useMemo(() => getGovernorateById(activeGovId), [activeGovId]);
  const activeNeighborhood = useMemo(
    () => getNeighborhoodById(activeGovId, activeNeighborhoodId),
    [activeGovId, activeNeighborhoodId],
  );
  const activeNeighborhoodLabel =
    siteConfig.neighborhoodNames[activeNeighborhood.id] || activeNeighborhood.name;

  const handleVoteGovernorate = useCallback(
    async (govId: GovernorateId) => {
      await castGovernorateBattleVote(battleRoundId, govId);
      soundEngine.playSuccessChime();
      showToast(`تم تسجيل فزعتك لمحافظة ${getGovernorateById(govId).name} في تحدي اليوم!`);
    },
    [battleRoundId, showToast],
  );

  const handleShareEntity = useCallback(
    async (
      kind: 'house' | 'business',
      govId: GovernorateId,
      neighborhoodId: string,
      id: string,
      title: string,
    ) => {
      const shareUrl = `${window.location.origin}/?gov=${encodeURIComponent(govId)}&hood=${encodeURIComponent(neighborhoodId)}&kind=${kind}&entity=${encodeURIComponent(id)}`;
      try {
        if (navigator.share) {
          await navigator.share({
            title: `${title} · ${siteConfig.siteTitle}`,
            text: `تعال زور ${title} في سوريا 3D!`,
            url: shareUrl,
          });
          return;
        }
      } catch {
        // Fallback to clipboard if user cancels or share API unavailable
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('تم نسخ الرابط المباشر! شاركه مع أصدقائك على واتساب وإنستغرام.');
      } catch {
        showToast(shareUrl);
      }
    },
    [siteConfig.siteTitle, showToast],
  );

  // Auto-open deep-linked house or business once its data arrives
  useEffect(() => {
    if (!initialDeepLink?.entityId || deepLinkOpenedRef.current) return;
    const targetId = initialDeepLink.entityId;
    if (initialDeepLink.kind !== 'business') {
      const matchedHouse = houses.find((h) => h.id === targetId);
      if (matchedHouse) {
        deepLinkOpenedRef.current = true;
        setActiveGovId(matchedHouse.governorateId);
        setActiveNeighborhoodId(matchedHouse.neighborhoodId);
        setFocusEntityId(matchedHouse.id);
        setSelectedEntity({ kind: 'house', data: matchedHouse });
        return;
      }
    }
    if (initialDeepLink.kind !== 'house') {
      const matchedBiz = businesses.find((b) => b.id === targetId);
      if (matchedBiz) {
        deepLinkOpenedRef.current = true;
        setActiveGovId(matchedBiz.governorateId);
        setActiveNeighborhoodId(matchedBiz.neighborhoodId);
        setFocusEntityId(matchedBiz.id);
        setSelectedEntity({ kind: 'business', data: matchedBiz });
      }
    }
  }, [initialDeepLink, houses, businesses]);

  const handleSelectMiniMapMarker = useCallback(
    (marker: MiniMapMarker) => {
      soundEngine.playUiClick();
      setFocusEntityId(marker.id);
      if (marker.kind === 'house') {
        const found = houses.find((h) => h.id === marker.id);
        if (found) setSelectedEntity({ kind: 'house', data: found });
      } else {
        const found = businesses.find((b) => b.id === marker.id);
        if (found) {
          setSelectedEntity({ kind: 'business', data: found });
          void trackBusinessAdEvent(found.id, 'view');
        }
      }
    },
    [houses, businesses],
  );

  const handleSelectGovernorate = useCallback(
    (govId: GovernorateId) => {
      const gov = getGovernorateById(govId);
      soundEngine.playWhoosh();
      setActiveGovId(govId);
      setInteriorTarget(null);
      setWalkMode(true);
      setSceneMode('neighborhood');
      setTopMenuOpen(false);

      if (cachedHouse && cachedHouse.governorateId === govId) {
        // Returning resident: go straight to their neighborhood and spawn right at their house doorstep!
        setActiveNeighborhoodId(cachedHouse.neighborhoodId);
        setFocusEntityId(cachedHouse.id);
        setShowHouseForm(false);
      } else {
        setActiveNeighborhoodId(gov.neighborhoods[0].id);
        setFocusEntityId(null);
        if (!cachedHouse) {
          setShowHouseForm(true);
        }
      }
    },
    [cachedHouse],
  );

  const handleSelectNeighborhood = useCallback((govId: GovernorateId, neighborhoodId: string) => {
    soundEngine.playWhoosh();
    setActiveGovId(govId);
    setActiveNeighborhoodId(neighborhoodId);
    setInteriorTarget(null);
    setWalkMode(true);
    setSceneMode('neighborhood');
    setFocusEntityId(null);
    setTopMenuOpen(false);
  }, []);

  const getNextPlotIndex = useCallback(
    (govId: GovernorateId, neighborhoodId: string) => {
      const used = new Set<number>();
      houses
        .filter((h) => h.governorateId === govId && h.neighborhoodId === neighborhoodId)
        .forEach((h) => used.add(h.plotIndex));
      businesses
        .filter((b) => b.governorateId === govId && b.neighborhoodId === neighborhoodId)
        .forEach((b) => used.add(b.plotIndex));
      let idx = 0;
      while (used.has(idx)) idx++;
      return idx;
    },
    [houses, businesses],
  );

  const handleBuildFollowerHouse = async (data: {
    instagramHandle: string;
    governorateId: GovernorateId;
    neighborhoodId: string;
    style: HouseStyle;
    accentColor: string;
    floors: number;
    welcomeNote?: string;
  }) => {
    const plotIndex = getNextPlotIndex(data.governorateId, data.neighborhoodId);
    const id = await createFollowerHouse({ ...data, plotIndex });
    soundEngine.playSuccessChime();
    const cleanHandle = data.instagramHandle.trim().slice(0, 60);
    const formattedHandle = cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`;
    const newCachedHouse: HouseRecord = {
      id,
      ownerUid: getVisitorId(),
      instagramHandle: formattedHandle,
      governorateId: data.governorateId,
      neighborhoodId: data.neighborhoodId,
      style: data.style,
      accentColor: data.accentColor,
      floors: data.floors,
      plotIndex,
      welcomeNote: data.welcomeNote,
      followerConfirmed: true,
      isPublic: true,
    };
    setCachedHouse(newCachedHouse);
    try {
      localStorage.setItem(USER_HOUSE_CACHE_KEY, JSON.stringify(newCachedHouse));
      localStorage.setItem('syria3d_built_house', '1');
    } catch {
      // Ignore storage error
    }
    setActiveGovId(data.governorateId);
    setActiveNeighborhoodId(data.neighborhoodId);
    setInteriorTarget(null);
    setWalkMode(true);
    setSceneMode('neighborhood');
    setFocusEntityId(id);
    showToast(`تم بناء بيتك (${formattedHandle}) في ${getGovernorateById(data.governorateId).name}! أهلاً بك أمام منزلك.`);
  };

  const handleCreateBusiness = async (data: {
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
    planAmountUsd: number;
    paymentMethod: 'card' | 'shamcash' | 'zaincash';
    cardLast4?: string;
  }) => {
    const plotIndex = getNextPlotIndex(data.governorateId, data.neighborhoodId);
    const id = await createCommercialBusinessWithOrder({ ...data, plotIndex });
    soundEngine.playSuccessChime();
    setActiveGovId(data.governorateId);
    setActiveNeighborhoodId(data.neighborhoodId);
    setInteriorTarget(null);
    setWalkMode(true);
    setSceneMode('neighborhood');
    setFocusEntityId(id);
    showToast(`تم اعتماد "${data.name}" وبناء متجره ثلاثي الأبعاد!`);
  };

  const handleOpenBusiness = useCallback((biz: BusinessRecord) => {
    setSelectedEntity({ kind: 'business', data: biz });
    void trackBusinessAdEvent(biz.id, 'view');
  }, []);

  const handleEnterInterior = (kind: 'house' | 'business', id: string) => {
    soundEngine.playDoorOpen();
    if (kind === 'business') {
      void trackBusinessAdEvent(id, 'enter3d');
    }
    setInteriorTarget({ kind, id });
    setSceneMode('interior');
    setNearbyEntity(null);
    setTopMenuOpen(false);
  };

  const handleExitInterior = () => {
    soundEngine.playDoorOpen();
    setFocusEntityId(interiorTarget?.id ?? null);
    setInteriorTarget(null);
    setWalkMode(true);
    setSceneMode('neighborhood');
  };

  const handleJumpToEntity = useCallback(
    (kind: 'house' | 'business', govId: GovernorateId, neighborhoodId: string, id: string) => {
      soundEngine.playWhoosh();
      setActiveGovId(govId);
      setActiveNeighborhoodId(neighborhoodId);
      setInteriorTarget(null);
      setWalkMode(true);
      setSceneMode('neighborhood');
      setFocusEntityId(id);
      setTopMenuOpen(false);

      if (kind === 'house') {
        const h = houses.find((x) => x.id === id);
        if (h) setSelectedEntity({ kind: 'house', data: h });
      } else {
        const b = businesses.find((x) => x.id === id);
        if (b) handleOpenBusiness(b);
      }
    },
    [houses, businesses, handleOpenBusiness],
  );

  const handleFlyToHouse = useCallback(
    (house: HouseRecord) => {
      setLeaderboardState((s) => ({ ...s, open: false }));
      handleJumpToEntity('house', house.governorateId, house.neighborhoodId, house.id);
    },
    [handleJumpToEntity],
  );

  const handleDeleteOrHideEntity = async (kind: 'house' | 'business', id: string, isSeed?: boolean) => {
    if (isSeed) {
      const nextHidden = Array.from(new Set([...siteConfig.hiddenSeedIds, id]));
      await saveSiteConfig({ ...siteConfig, hiddenSeedIds: nextHidden });
      showToast('تم إخفاء النموذج الافتراضي.');
    } else {
      await deleteHouseOrBusiness(kind, id);
      showToast(kind === 'house' ? 'تم حذف البيت.' : 'تم حذف المشروع التجاري.');
    }
  };

  const handleJoystickChange = useCallback((forward: number, right: number) => {
    walkJoystickRef.current.forward = forward;
    walkJoystickRef.current.right = right;
  }, []);

  const toggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    soundEngine.setMuted(next);
    if (!next) {
      soundEngine.unlock();
      soundEngine.playUiClick();
    }
  };

  const showJoystick =
    !reelsMode && (sceneMode === 'interior' || (sceneMode === 'neighborhood' && walkMode));

  if (isAdminRoute) {
    return (
      <div className="h-[100dvh] max-h-[100dvh] w-screen overflow-hidden bg-[#0b1220]" dir="rtl">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-sm font-bold text-amber-300">
              جارٍ تحميل لوحة التحكم...
            </div>
          }
        >
          <AdminPortalPage
            user={user}
            siteConfig={siteConfig}
            houses={houses}
            businesses={businesses}
            orders={orders}
            adStats={adStats}
            onExitPortal={exitAdminPortal}
            onStartReelsMode={handleStartReelsMode}
            onSaveSiteConfig={saveSiteConfig}
            onOpenAddBusiness={() => setShowCommercialModal(true)}
            onUpdateHouse={updateHouseAdmin}
            onUpdateBusiness={updateBusinessAdmin}
            onDeleteEntity={handleDeleteOrHideEntity}
            onResetAdStats={resetBusinessAdStats}
            onJumpToEntity={handleJumpToEntity}
          />

          {isAdminSessionActive && showCommercialModal && (
            <CommercialModal
              isOpen={showCommercialModal}
              initialGovId={activeGovId}
              initialNeighborhoodId={activeNeighborhoodId}
              priceUsd={siteConfig.adPackagePriceUsd}
              onClose={() => setShowCommercialModal(false)}
              onSubmitBusiness={handleCreateBusiness}
            />
          )}
        </Suspense>
      </div>
    );
  }

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#0b1220] text-[#f5f2eb]" dir="rtl">
      {/* Unobstructed Full-Viewport 3D Scene (Zero bottom bar everywhere) */}
      <Syria3DViewport
        sceneMode={sceneMode}
        activeGovId={activeGovId}
        activeNeighborhoodId={activeNeighborhoodId}
        houses={houses}
        businesses={businesses}
        timeOfDay={timeOfDay}
        walkMode={walkMode}
        avatarConfig={avatarConfig}
        leadingGovId={leadingGovId}
        reelsMode={reelsMode && isFirebaseAdmin}
        interiorTarget={interiorTarget}
        focusEntityId={focusEntityId}
        resetCameraSignal={resetCameraSignal}
        zoomActionSignal={zoomActionSignal}
        jumpSignal={jumpSignal}
        governorateSubtitles={siteConfig.governorateSubtitles}
        onSelectGovernorate={handleSelectGovernorate}
        onSelectHouse={(h) => setSelectedEntity({ kind: 'house', data: h })}
        onSelectBusiness={handleOpenBusiness}
        onNearbyChange={setNearbyEntity}
        onMiniMapLayoutChange={setMiniMapLayout}
        playerPoseRef={playerPoseRef}
        walkJoystickRef={walkJoystickRef}
      />

      {/* Live Interactive Mini-Map inside Neighborhood */}
      {!reelsMode && sceneMode === 'neighborhood' && miniMapLayout && (
        <Suspense fallback={null}>
          <NeighborhoodMiniMap
            layout={miniMapLayout}
            playerPoseRef={playerPoseRef}
            neighborhoodLabel={activeNeighborhoodLabel}
            onSelectMarker={handleSelectMiniMapMarker}
          />
        </Suspense>
      )}

      {/* Responsive Top Bar — Hidden completely on the 3D Syria Map landing screen and Reels mode */}
      {!reelsMode && sceneMode !== 'map' && (
        <header className="pointer-events-auto absolute top-0 right-0 left-0 z-30 flex h-13 items-center justify-between gap-1.5 border-b border-white/10 bg-[#0e141d]/95 px-2.5 pt-[env(safe-area-inset-top)] sm:h-14 sm:gap-5 sm:px-6">
          {/* Zone 1: Brand Wordmark / Back to Syria Map */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playWhoosh();
              setInteriorTarget(null);
              setFocusEntityId(null);
              setSceneMode('map');
              setTopMenuOpen(false);
            }}
            className="font-display max-w-[110px] truncate text-sm font-extrabold tracking-tight text-amber-400 whitespace-nowrap shrink-0 sm:max-w-none sm:text-lg"
          >
            {siteConfig.siteTitle}
          </button>

          {/* Zone 2: Nav Links (Desktop) */}
          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => {
                soundEngine.playWhoosh();
                setInteriorTarget(null);
                setFocusEntityId(null);
                setSceneMode('map');
                setTopMenuOpen(false);
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              خريطة سوريا
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setShowBattleModal(true);
                setTopMenuOpen(false);
              }}
              className="flex items-center gap-1 text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Swords className="h-3.5 w-3.5" />
              <span>تحدي المحافظات</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setLeaderboardState({ open: true, tab: 'residents' });
                setTopMenuOpen(false);
              }}
              className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-300" />
              <span>المتصدرين</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setShowShopModal(true);
                setTopMenuOpen(false);
              }}
              className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-emerald-300" />
              <span>المتجر</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setDirectoryState({ open: true, tab: 'businesses' });
                setTopMenuOpen(false);
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              الدليل التجاري
            </button>
            {cachedHouse && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playWhoosh();
                    handleSelectGovernorate(cachedHouse.governorateId);
                  }}
                  className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 text-amber-300"
                >
                  بيتي
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleShareEntity(
                      'house',
                      cachedHouse.governorateId,
                      cachedHouse.neighborhoodId,
                      cachedHouse.id,
                      `بيت ${cachedHouse.instagramHandle}`,
                    );
                  }}
                  className="flex items-center gap-1 hover:text-emerald-200 transition-colors whitespace-nowrap shrink-0 text-emerald-300"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>شارك بيتي</span>
                </button>
              </>
            )}
          </nav>

          {/* Zone 3: Back to Map + Avatar + Controls + Sound + Search */}
          <div className="flex items-center gap-1 shrink-0 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playWhoosh();
                setInteriorTarget(null);
                setFocusEntityId(null);
                setSceneMode('map');
                setTopMenuOpen(false);
              }}
              aria-label="العودة لخريطة سوريا"
              className="flex min-h-[38px] items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 hover:text-white whitespace-nowrap sm:px-2.5"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">خريطة سوريا</span>
              <span className="xs:hidden sm:hidden">الخريطة</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setShowAvatarModal(true);
                setTopMenuOpen(false);
              }}
              aria-label="تخصيص شخصيتي"
              title="تخصيص شخصيتي مجاناً"
              className="flex min-h-[38px] items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 hover:text-white whitespace-nowrap sm:px-2.5"
            >
              <UserRound className="h-3.5 w-3.5" />
              <span>شكلي</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setTopMenuOpen((v) => !v);
              }}
              aria-label="قائمة الأحياء والتحكم"
              className={`flex min-h-[38px] items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap sm:gap-1.5 sm:px-2.5 ${
                topMenuOpen
                  ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                  : 'border-white/15 bg-[#18212e] text-slate-200 hover:text-white'
              }`}
            >
              {topMenuOpen ? <X className="h-3.5 w-3.5" /> : <SlidersHorizontal className="h-3.5 w-3.5" />}
              <span>التنقل</span>
            </button>

            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-white/15 bg-[#18212e] text-slate-200 hover:text-white"
            >
              {soundMuted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4 text-amber-300" />}
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setLeaderboardState({ open: true, tab: 'residents' });
                setTopMenuOpen(false);
              }}
              aria-label="دوّر بيتك والمتصدرين"
              title="دوّر بيتك والمتصدرين"
              className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-white/15 bg-[#18212e] text-slate-200 hover:text-white"
            >
              <Search className="h-4 w-4" />
            </button>
          </div>
        </header>
      )}

      {/* Top Dropdown Controls Drawer (Only inside neighborhood/interior) */}
      {!reelsMode && sceneMode !== 'map' && topMenuOpen && (
        <div className="custom-scroll pointer-events-auto absolute top-14 right-2 left-2 z-30 max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-2xl border border-white/15 bg-[#0e141d]/95 p-3 shadow-2xl sm:top-16 sm:right-auto sm:left-6 sm:w-[400px] sm:p-4">
          <div className="space-y-3">
            {/* Quick Phase 1 Shortcuts */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setShowBattleModal(true);
                  setTopMenuOpen(false);
                }}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25"
              >
                <Swords className="h-3.5 w-3.5" />
                <span>تحدي المحافظات</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setShowShopModal(true);
                  setTopMenuOpen(false);
                }}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>متجر التطويرات</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setLeaderboardState({ open: true, tab: 'residents' });
                  setTopMenuOpen(false);
                }}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#18212e] px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-300" />
                <span>دوّر بيتك / المتصدرين</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setDirectoryState({ open: true, tab: 'businesses' });
                  setTopMenuOpen(false);
                }}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#18212e] px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400"
              >
                <Search className="h-3.5 w-3.5 text-amber-300" />
                <span>الدليل التجاري</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">المحافظة</label>
                <select
                  aria-label="اختر المحافظة"
                  value={activeGovId}
                  onChange={(e) => handleSelectGovernorate(e.target.value as GovernorateId)}
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#18212e] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
                >
                  {GOVERNORATES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">الحي والمعلم</label>
                <select
                  aria-label="اختر الحي"
                  value={activeNeighborhoodId}
                  onChange={(e) => handleSelectNeighborhood(activeGovId, e.target.value)}
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#18212e] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
                >
                  {activeGov.neighborhoods.map((n) => {
                    const hoodHouseCount = houses.filter(
                      (h) => h.governorateId === activeGovId && h.neighborhoodId === n.id,
                    ).length;
                    return (
                      <option key={n.id} value={n.id}>
                        حي {siteConfig.neighborhoodNames[n.id] || n.name}
                        {hoodHouseCount >= 10 ? ` (${hoodHouseCount} بيت)` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div>
              <div className="mb-1 text-[11px] font-semibold text-slate-400">وضع العرض</div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#18212e] p-1">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playWhoosh();
                    setInteriorTarget(null);
                    setFocusEntityId(null);
                    setSceneMode('map');
                    setTopMenuOpen(false);
                  }}
                  className="flex min-h-[34px] items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  الخريطة
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setInteriorTarget(null);
                    setWalkMode(true);
                    setSceneMode('neighborhood');
                    setTopMenuOpen(false);
                  }}
                  className={`flex min-h-[34px] items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-semibold ${
                    sceneMode === 'neighborhood' && walkMode
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Footprints className="h-3.5 w-3.5" />
                  تجول
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setInteriorTarget(null);
                    setWalkMode(false);
                    setSceneMode('neighborhood');
                    setTopMenuOpen(false);
                  }}
                  className={`flex min-h-[34px] items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-semibold ${
                    sceneMode === 'neighborhood' && !walkMode
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  تحليق
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1 rounded-lg bg-[#18212e] p-1">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setTimeOfDay('day');
                  }}
                  aria-label="نهار"
                  className={`flex min-h-[32px] items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold ${
                    timeOfDay === 'day' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                  نهار
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setTimeOfDay('sunset');
                  }}
                  aria-label="غروب"
                  className={`flex min-h-[32px] items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold ${
                    timeOfDay === 'sunset' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Sunset className="h-3.5 w-3.5" />
                  غروب
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setTimeOfDay('night');
                  }}
                  aria-label="ليل"
                  className={`flex min-h-[32px] items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold ${
                    timeOfDay === 'night' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                  ليل
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setShowHouseForm(true);
                  setTopMenuOpen(false);
                }}
                className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 whitespace-nowrap"
              >
                <Home className="h-3.5 w-3.5" />
                {cachedHouse ? 'بناء بيت إضافي' : 'بناء بيتي'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setResetCameraSignal((n) => n + 1);
                  setTopMenuOpen(false);
                }}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#18212e] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
                توسيط زاوية الكاميرا
              </button>

              {cachedHouse && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectGovernorate(cachedHouse.governorateId);
                      setTopMenuOpen(false);
                    }}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <Home className="h-3.5 w-3.5" />
                    الذهاب إلى بيتي
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTopMenuOpen(false);
                      void handleShareEntity(
                        'house',
                        cachedHouse.governorateId,
                        cachedHouse.neighborhoodId,
                        cachedHouse.id,
                        `بيت ${cachedHouse.instagramHandle}`,
                      );
                    }}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    شارك رابط بيتي
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Syria Map Landing Screen: Interactive Phase 1 HUD (Battle, Search, Leaderboard, Shop, Guide) */}
      {!reelsMode && sceneMode === 'map' && (
        <div className="pointer-events-none absolute top-[max(0.7rem,env(safe-area-inset-top))] right-2.5 left-2.5 z-20 flex flex-col items-center gap-1.5 sm:right-6 sm:left-6 sm:gap-2">
          {/* Primary Row: Governorates Daily Battle Pill + Live House Counter */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setShowBattleModal(true);
              }}
              className="flex min-h-[38px] items-center gap-2 rounded-full border border-amber-400/60 bg-[#0e141d]/95 px-3.5 py-1.5 text-xs font-extrabold text-amber-200 shadow-2xl transition-colors hover:border-amber-300 hover:bg-[#18212e]"
            >
              {leadingGovRow ? (
                <>
                  <Crown className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>المتصدرة: {leadingGovRow.name}</span>
                </>
              ) : (
                <>
                  <Swords className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>تحدي المحافظات اليومي</span>
                </>
              )}
              <span
                className="rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300 tabular-nums"
                dir="ltr"
              >
                {formatBattleCountdown(battleMsLeft)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setLeaderboardState({ open: true, tab: 'residents' });
              }}
              className="flex min-h-[38px] items-center gap-1.5 rounded-full border border-emerald-400/45 bg-[#0e141d]/95 px-3 py-1.5 text-xs font-bold text-emerald-300 shadow-xl hover:border-emerald-300 hover:bg-[#18212e] tabular-nums"
            >
              <Home className="h-3.5 w-3.5 shrink-0" />
              <span>{houses.length.toLocaleString('en-US')} بيت</span>
            </button>
          </div>

          {/* Secondary Action Strip */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setLeaderboardState({ open: true, tab: 'residents' });
              }}
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-[#0e141d]/90 px-2.5 py-1 text-[11px] font-bold text-slate-100 shadow-lg hover:border-amber-400/60 hover:bg-[#18212e] sm:px-3 sm:text-xs"
            >
              <Search className="h-3.5 w-3.5 text-amber-300" />
              <span>دوّر بيتك</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setLeaderboardState({ open: true, tab: 'governorates' });
              }}
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-[#0e141d]/90 px-2.5 py-1 text-[11px] font-bold text-slate-100 shadow-lg hover:border-amber-400/60 hover:bg-[#18212e] sm:px-3 sm:text-xs"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-300" />
              <span>المتصدرين</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setShowShopModal(true);
              }}
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-emerald-400/35 bg-[#0e141d]/90 px-2.5 py-1 text-[11px] font-bold text-emerald-200 shadow-lg hover:border-emerald-400 hover:bg-[#18212e] sm:px-3 sm:text-xs"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-emerald-300" />
              <span>المتجر</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setLeaderboardState({ open: true, tab: 'howto' });
              }}
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-[#0e141d]/90 px-2.5 py-1 text-[11px] font-bold text-slate-100 shadow-lg hover:border-amber-400/60 hover:bg-[#18212e] sm:px-3 sm:text-xs"
            >
              <HelpCircle className="h-3.5 w-3.5 text-sky-300" />
              <span>كيف يطلع بيتي؟</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setDirectoryState({ open: true, tab: 'all' });
              }}
              aria-label="دليل سريع نصي"
              title="تصفح المحافظات والمحلات والبيوت"
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-[#0e141d]/90 px-2.5 py-1 text-[11px] font-semibold text-slate-300 shadow-lg hover:border-amber-400/50 hover:bg-[#18212e] hover:text-white sm:px-3 sm:text-xs"
            >
              <MapIcon className="h-3.5 w-3.5 text-amber-300" />
              <span>الدليل</span>
            </button>
          </div>

          <div className="max-w-full truncate px-2 text-center text-[11px] font-semibold text-white/90 drop-shadow sm:text-xs">
            {cachedHouse
              ? `اختر محافظتك · بيتك (${cachedHouse.instagramHandle}) محفوظ في ${getGovernorateById(cachedHouse.governorateId).name}`
              : `${siteConfig.mapBannerText} · اختر محافظتك على الخريطة للبدء`}
          </div>
        </div>
      )}

      {/* Offline Status Pill */}
      {!reelsMode && isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-amber-400/40 bg-[#121923]/95 px-3.5 py-1.5 text-[11px] font-bold text-amber-300 shadow-xl"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>بدون إنترنت · تتصفح النسخة المحفوظة</span>
        </div>
      )}

      {/* Quiet Context Header Strip (Neighborhood & Interior only) */}
      {!reelsMode && sceneMode !== 'map' && (
        <div className="pointer-events-none absolute top-14 right-3 left-3 z-10 flex flex-col gap-1 pt-1.5 sm:top-16 sm:right-6 sm:left-6">
          <div className="truncate text-[11px] font-semibold text-white drop-shadow sm:text-xs">
            {sceneMode === 'neighborhood' && (() => {
              const count = houses.filter((h) => h.governorateId === activeGovId && h.neighborhoodId === activeNeighborhoodId).length;
              return `${activeGov.name} · حي ${activeNeighborhoodLabel} (${count > 0 ? `${count} بيت` : 'جاهز للبيوت الأولى'}) · اسحب للنظر وبناء بيتك`;
            })()}
            {sceneMode === 'interior' && `داخل المبنى · اسحب للنظر حول الغرفة وتحرّك بالجويستيك أو WASD`}
          </div>
          {siteConfig.announcementText && (
            <div className="truncate text-[11px] font-semibold text-amber-300 drop-shadow">
              {siteConfig.announcementText}
            </div>
          )}
        </div>
      )}

      {/* Quick Camera & Mode Controls (Bottom-Left) */}
      {!reelsMode && (
        <div className="pointer-events-auto fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(0.85rem,env(safe-area-inset-left))] z-20 flex flex-col items-start gap-2 sm:bottom-6 sm:left-6">
          {sceneMode === 'neighborhood' && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setWalkMode((w) => !w);
              }}
              aria-label={walkMode ? 'التبديل إلى وضع التحليق' : 'التبديل إلى وضع التجول'}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-400/50 bg-[#0e141d]/95 px-3 py-1.5 text-xs font-bold text-amber-300 shadow-xl hover:border-amber-400 hover:bg-[#18212e] hover:text-white"
            >
              {walkMode ? <Eye className="h-4 w-4 shrink-0" /> : <Footprints className="h-4 w-4 shrink-0" />}
              <span>{walkMode ? 'تحليق حر' : 'تجول مشياً'}</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0e141d]/95 p-1 shadow-xl">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setZoomActionSignal((prev) => ({ dir: -1, seq: (prev?.seq ?? 0) + 1 }));
              }}
              aria-label="تقريب الكاميرا"
              title="تقريب (+)"
              className="flex h-[38px] w-[38px] items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-[#18212e] hover:text-amber-300 active:scale-95"
            >
              <ZoomIn className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setZoomActionSignal((prev) => ({ dir: 1, seq: (prev?.seq ?? 0) + 1 }));
              }}
              aria-label="إبعاد الكاميرا"
              title="إبعاد (-)"
              className="flex h-[38px] w-[38px] items-center justify-center rounded-lg text-slate-200 transition-colors hover:bg-[#18212e] hover:text-amber-300 active:scale-95"
            >
              <ZoomOut className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setResetCameraSignal((n) => n + 1);
              }}
              aria-label="توسيط الكاميرا"
              title="توسيط الكاميرا"
              className="flex h-[38px] w-[38px] items-center justify-center rounded-lg text-amber-300 transition-colors hover:bg-[#18212e] hover:text-white active:scale-95"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Analog Virtual Joystick + Jump + Proximity Enter + Exit Building Button */}
      {showJoystick && (
        <div className="pointer-events-auto fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(0.85rem,env(safe-area-inset-right))] z-20 flex flex-col items-end gap-2 sm:bottom-6 sm:right-6">
          {sceneMode === 'neighborhood' && nearbyEntity && (
            <button
              type="button"
              onClick={() => {
                if (nearbyEntity.kind === 'house') {
                  const found = houses.find((h) => h.id === nearbyEntity.id);
                  if (found) setSelectedEntity({ kind: 'house', data: found });
                } else {
                  const found = businesses.find((b) => b.id === nearbyEntity.id);
                  if (found) handleOpenBusiness(found);
                }
                soundEngine.playUiClick();
              }}
              className="flex min-h-[42px] max-w-[230px] items-center gap-1.5 truncate rounded-xl border border-amber-400/60 bg-[#0e141d]/95 px-3 py-2 text-xs font-bold text-amber-300 shadow-xl hover:bg-[#1a2330] sm:max-w-[260px]"
            >
              <DoorOpen className="h-4 w-4 shrink-0" />
              <span className="truncate">عرض ودخول: {nearbyEntity.label}</span>
            </button>
          )}

          {sceneMode === 'interior' && (
            <button
              type="button"
              onClick={handleExitInterior}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-300/40 bg-[#0e141d]/95 px-3.5 py-2 text-xs font-bold text-amber-300 shadow-lg hover:bg-[#1a2330]"
            >
              <DoorClosed className="h-4 w-4" />
              خروج للحي
            </button>
          )}

          <div dir="ltr" className="flex items-end gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                soundEngine.playUiClick();
                setJumpSignal((n) => n + 1);
              }}
              aria-label="قفز"
              title="قفز (Space)"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-[#0e141d]/95 text-amber-300 shadow-xl transition-transform hover:border-amber-400/60 hover:bg-[#18212e] active:scale-90"
            >
              <ArrowUp className="h-5 w-5" />
            </button>

            <VirtualJoystick onChange={handleJoystickChange} />
          </div>
        </div>
      )}

      {/* Admin-Only Cinematic Reels Recording Studio */}
      {reelsMode && isFirebaseAdmin && (
        <>
          {reelsFrameGuide && (
            <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center p-2">
              <div className="relative aspect-[9/16] h-[94dvh] max-w-[94vw] rounded-2xl border-2 border-dashed border-amber-400/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]">
                <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 text-[11px] font-bold text-amber-300">
                  9:16 Reels Frame · @{siteConfig.officialInstagram.replace(/^@/, '') || 'Syria3d.sy'}
                </div>
              </div>
            </div>
          )}

          {reelsControlsHidden ? (
            <button
              type="button"
              onClick={() => setReelsControlsHidden(false)}
              className="pointer-events-auto fixed top-3 right-3 z-40 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/40 px-3 py-1.5 text-[11px] font-semibold text-white/70 opacity-40 transition-opacity hover:opacity-100"
            >
              <Clapperboard className="h-3.5 w-3.5" />
              <span>إظهار أدوات التصوير (Esc)</span>
            </button>
          ) : (
            <div className="pointer-events-auto fixed bottom-4 left-1/2 z-40 flex w-[94vw] max-w-3xl -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-fuchsia-400/45 bg-[#0e141d]/95 p-2.5 text-xs shadow-2xl">
              <span className="flex items-center gap-1 rounded-lg bg-fuchsia-500/20 px-2.5 py-1 font-bold text-fuchsia-200">
                <Clapperboard className="h-3.5 w-3.5" />
                استوديو الريلز
              </span>

              <button
                type="button"
                onClick={() => {
                  setInteriorTarget(null);
                  setFocusEntityId(null);
                  setWalkMode(false);
                  setSceneMode('map');
                }}
                className={`rounded-lg px-2.5 py-1.5 font-semibold ${
                  sceneMode === 'map'
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-white/15 bg-[#18212e] text-slate-200'
                }`}
              >
                خريطة سوريا
              </button>

              <button
                type="button"
                onClick={() => {
                  const targetGov = leadingGovId || activeGovId;
                  const gov = getGovernorateById(targetGov);
                  setActiveGovId(targetGov);
                  setActiveNeighborhoodId(gov.neighborhoods[0].id);
                  setInteriorTarget(null);
                  setFocusEntityId(null);
                  setWalkMode(false);
                  setSceneMode('neighborhood');
                }}
                className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                المحافظة المتصدرة
              </button>

              {houses.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const latest = houses[0];
                    setActiveGovId(latest.governorateId);
                    setActiveNeighborhoodId(latest.neighborhoodId);
                    setInteriorTarget(null);
                    setFocusEntityId(latest.id);
                    setWalkMode(false);
                    setSceneMode('neighborhood');
                  }}
                  className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  آخر بيت ({houses[0].instagramHandle})
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setTimeOfDay((t) => (t === 'day' ? 'sunset' : t === 'sunset' ? 'night' : 'day'))
                }
                className="rounded-lg border border-white/15 bg-[#18212e] px-2.5 py-1.5 font-semibold text-slate-200 hover:border-amber-400"
              >
                الإضاءة: {timeOfDay === 'day' ? 'نهار' : timeOfDay === 'sunset' ? 'غروب' : 'ليل'}
              </button>

              <button
                type="button"
                onClick={() => setReelsFrameGuide((v) => !v)}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold ${
                  reelsFrameGuide
                    ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border border-white/15 bg-[#18212e] text-slate-300'
                }`}
              >
                <Frame className="h-3.5 w-3.5" />
                <span>إطار 9:16</span>
              </button>

              <button
                type="button"
                onClick={() => setReelsControlsHidden(true)}
                className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#18212e] px-2.5 py-1.5 font-semibold text-slate-200 hover:text-white"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>إخفاء الشريط</span>
              </button>

              <button
                type="button"
                onClick={handleExitReelsToAdmin}
                className="flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-500"
              >
                <X className="h-3.5 w-3.5" />
                <span>رجوع للأدمن</span>
              </button>
            </div>
          )}
        </>
      )}

      {/* Toast Notification */}
      {!reelsMode && toastMsg && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-50 w-[90vw] max-w-md -translate-x-1/2 rounded-xl border border-amber-400/40 bg-[#121923] px-4 py-2.5 text-center text-xs font-semibold text-amber-300 shadow-2xl sm:top-20 sm:text-sm">
          {toastMsg}
        </div>
      )}

      {/* Lazy-Loaded Modals (Chunks fetched only when opened) */}
      <Suspense fallback={null}>
        {showHouseForm && (
          <OnboardingModal
            isOpen={showHouseForm}
            initialGovId={activeGovId}
            initialNeighborhoodId={activeNeighborhoodId}
            officialInstagram={siteConfig.officialInstagram}
            onClose={() => setShowHouseForm(false)}
            onSubmitHouse={handleBuildFollowerHouse}
          />
        )}

        {showAvatarModal && (
          <AvatarCustomizerModal
            isOpen={showAvatarModal}
            config={avatarConfig}
            onChange={handleAvatarChange}
            onClose={() => setShowAvatarModal(false)}
          />
        )}

        {showBattleModal && (
          <GovernorateBattleModal
            isOpen={showBattleModal}
            roundId={battleRoundId}
            standings={battleStandings}
            userVotedGovId={battleSummary.userVotedGovId}
            officialInstagram={siteConfig.officialInstagram}
            houses={houses}
            onVoteGovernorate={handleVoteGovernorate}
            onEnterGovernorate={(govId) => {
              setShowBattleModal(false);
              handleSelectGovernorate(govId);
            }}
            onClose={() => setShowBattleModal(false)}
          />
        )}

        {leaderboardState.open && (
          <LeaderboardModal
            isOpen={leaderboardState.open}
            initialTab={leaderboardState.tab}
            houses={houses}
            battleStandings={battleStandings}
            officialInstagram={siteConfig.officialInstagram}
            onFlyToHouse={handleFlyToHouse}
            onEnterGovernorate={(govId) => {
              setLeaderboardState((s) => ({ ...s, open: false }));
              handleSelectGovernorate(govId);
            }}
            onOpenBuildHouse={() => {
              setLeaderboardState((s) => ({ ...s, open: false }));
              setShowHouseForm(true);
            }}
            onClose={() => setLeaderboardState((s) => ({ ...s, open: false }))}
          />
        )}

        {showShopModal && (
          <ShopModal
            isOpen={showShopModal}
            activeGovId={activeGovId}
            userHandle={cachedHouse?.instagramHandle ?? null}
            adContactWhatsapp={siteConfig.adContactWhatsapp}
            adPackagePriceUsd={siteConfig.adPackagePriceUsd}
            officialInstagram={siteConfig.officialInstagram}
            onClose={() => setShowShopModal(false)}
          />
        )}

        {selectedEntity && (
          <EntityInspectorModal
            selected={selectedEntity}
            user={user}
            onClose={() => setSelectedEntity(null)}
            onEnterInterior={handleEnterInterior}
            onShareEntity={handleShareEntity}
            onTrackBusinessAction={(bizId, metric) => {
              void trackBusinessAdEvent(bizId, metric);
            }}
            onDeleteEntity={async (kind, id) => {
              await handleDeleteOrHideEntity(kind, id);
            }}
          />
        )}

        {directoryState.open && (
          <DirectoryModal
            isOpen={directoryState.open}
            initialTab={directoryState.tab}
            houses={houses}
            businesses={businesses}
            adContactWhatsapp={siteConfig.adContactWhatsapp}
            adPackagePriceUsd={siteConfig.adPackagePriceUsd}
            onClose={() => setDirectoryState((s) => ({ ...s, open: false }))}
            onJumpToEntity={handleJumpToEntity}
            onJumpToNeighborhood={handleSelectNeighborhood}
          />
        )}
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
