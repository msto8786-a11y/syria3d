import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  ArrowRight,
  ArrowUp,
  CircleDot,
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
  SlidersHorizontal,
  Square,
  Store,
  Sun,
  Sunset,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  DEFAULT_SITE_CONFIG,
  getDamascusBattleRoundId,
  getGovernorateById,
  getMsUntilNextDamascusRound,
  getNeighborhoodById,
  GOVERNORATES,
  SEED_BUSINESSES,
  SEED_HOUSES,
  type AdStatsRecord,
  type BattleRoundState,
  type BusinessCategory,
  type BusinessOrderRecord,
  type BusinessRecord,
  type GovernorateId,
  type HouseRecord,
  type HouseStyle,
  type MapStatsSummary,
  type PaymentMethod,
  type ReelPresetId,
  type ReelTimelineSpec,
  type SiteConfig,
  type TimeOfDay,
} from './data/syriaData';
import {
  createCommercialBusinessWithOrder,
  createFollowerHouse,
  deleteHouseOrBusiness,
  dropBattleSoldier,
  fetchMapStats,
  fetchNeighborhoodHouses,
  getVisitorId,
  isAdminUser,
  resetBusinessAdStats,
  saveSiteConfig,
  searchHousesOnline,
  subscribeAllAdStats,
  subscribeAuth,
  subscribeBattleRound,
  subscribeBusinessOrders,
  subscribePublicBusinesses,
  subscribePublicHouses,
  subscribeSiteConfig,
  trackBusinessAdEvent,
  updateBusinessAdmin,
  updateHouseAdmin,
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
import {
  buildDefaultReelTimeline,
  ReelBroadcastOverlay,
} from './components/ReelBroadcastOverlay';
import {
  isBrowserReelRecordingSupported,
  startAutomated916ReelRecording,
  triggerBlobDownload,
  type ActiveReelRecording,
} from './utils/reelRecorder';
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
const GovernorateBattleModal = lazy(() =>
  import('./components/GovernorateBattleModal').then((m) => ({ default: m.GovernorateBattleModal })),
);
const LeaderboardModal = lazy(() =>
  import('./components/LeaderboardModal').then((m) => ({ default: m.LeaderboardModal })),
);

const USER_HOUSE_CACHE_KEY = 'syria3d_user_house_cache';
const PRIVATE_ADMIN_PATH = '/portal-syria3d-mgmt-742';

function formatBattleCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface InitialDeepLink {
  govId: GovernorateId;
  hoodId: string;
  entityId: string | null;
  kind: 'house' | 'business' | null;
}

interface AutoShootParams {
  enabled: boolean;
  preset: ReelPresetId;
  govId: GovernorateId | null;
  hoodId: string | null;
  handle: string | null;
  timeOfDay: TimeOfDay | null;
  seekMode: boolean;
  initialT: number;
  nocap: boolean;
  durationSec: number;
  countOverride: number | null;
  breaking: boolean;
}

function parseAutoShootParams(): AutoShootParams {
  const empty: AutoShootParams = {
    enabled: false,
    preset: 'battle-arena',
    govId: null,
    hoodId: null,
    handle: null,
    timeOfDay: null,
    seekMode: false,
    initialT: 0,
    nocap: false,
    durationSec: 22,
    countOverride: null,
    breaking: false,
  };
  if (typeof window === 'undefined') return empty;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autoshoot') !== '1') return empty;
    const rawPreset = params.get('preset');
    const preset: ReelPresetId =
      rawPreset === 'growth-story' ||
      rawPreset === 'house-spotlight' ||
      rawPreset === 'neighborhood-tour'
        ? rawPreset
        : 'battle-arena';
    const rawGov = params.get('gov');
    const matchedGov = GOVERNORATES.find((g) => g.id === rawGov) || null;
    const rawHood = params.get('hood');
    const matchedHood =
      matchedGov?.neighborhoods.find((n) => n.id === rawHood)?.id ||
      matchedGov?.neighborhoods[0]?.id ||
      null;
    const rawTime = params.get('time');
    const timeOfDay: TimeOfDay | null =
      rawTime === 'day' || rawTime === 'sunset' || rawTime === 'night' ? rawTime : null;
    const handle = params.get('handle')?.trim().replace(/^@+/, '') || null;
    const rawT = params.get('t');
    const initialT = rawT !== null && Number.isFinite(Number(rawT)) ? Math.max(0, Number(rawT)) : 0;
    const seekMode = params.get('seekmode') === '1' || rawT !== null;
    const nocap = params.get('nocap') === '1' || params.has('nocap') && params.get('nocap') !== '0';
    const rawDur = Number(params.get('dur') || params.get('duration') || 22);
    const durationSec = Number.isFinite(rawDur) ? Math.max(6, Math.min(45, rawDur)) : 22;
    const rawCount = params.get('count');
    const countOverride =
      rawCount !== null && Number.isFinite(Number(rawCount))
        ? Math.max(0, Math.round(Number(rawCount)))
        : null;
    const breaking = params.get('breaking') === '1';
    return {
      enabled: true,
      preset,
      govId: matchedGov?.id || null,
      hoodId: matchedHood,
      handle,
      timeOfDay,
      seekMode,
      initialT,
      nocap,
      durationSec,
      countOverride,
      breaking,
    };
  } catch {
    return empty;
  }
}

function parseInitialDeepLink(): InitialDeepLink | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autoshoot') === '1') return null;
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
        floors: Math.max(1, Math.min(4, Number(parsed.floors || 2))),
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
  const autoShoot = useMemo(() => parseAutoShootParams(), []);
  const initialDeepLink = useMemo(() => parseInitialDeepLink(), []);
  const deepLinkOpenedRef = useRef(false);

  const [isAdminRoute, setIsAdminRoute] = useState(() => isAdminPath(window.location.pathname));
  const [user, setUser] = useState<User | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);

  // Chunk-loaded houses (only active neighborhood chunk!) + lightweight map stats summary
  const [mapStats, setMapStats] = useState<MapStatsSummary>({
    totalHouses: 0,
    housesByGov: {},
    housesByHood: {},
    topHouses: [],
  });
  const [chunkHouses, setChunkHouses] = useState<HouseRecord[]>([]);
  const [adminAllHouses, setAdminAllHouses] = useState<HouseRecord[]>([]);
  const [chunkFallbackToLive, setChunkFallbackToLive] = useState(false);

  const [dbBusinesses, setDbBusinesses] = useState<BusinessRecord[]>([]);
  const [orders, setOrders] = useState<BusinessOrderRecord[]>([]);
  const [adStats, setAdStats] = useState<Record<string, AdStatsRecord>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // First screen is the 3D Syria Map directly (unless opened via deep link or autoshoot neighborhood preset)
  const [sceneMode, setSceneMode] = useState<SceneMode>(() => {
    if (autoShoot.enabled) {
      return autoShoot.preset === 'battle-arena' ? 'map' : 'neighborhood';
    }
    return initialDeepLink ? 'neighborhood' : 'map';
  });
  const [activeGovId, setActiveGovId] = useState<GovernorateId>(
    () => autoShoot.govId ?? initialDeepLink?.govId ?? 'damascus',
  );
  const [activeNeighborhoodId, setActiveNeighborhoodId] = useState<string>(
    () => autoShoot.hoodId ?? initialDeepLink?.hoodId ?? 'damascus-bab-touma',
  );
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(() => autoShoot.timeOfDay ?? 'day');
  const [walkMode, setWalkMode] = useState(() => !autoShoot.enabled);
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

  // Daily Syria Governorates Live Battle (single aggregated doc!)
  const [battleRoundId, setBattleRoundId] = useState<string>(() => getDamascusBattleRoundId());
  const [battleMsLeft, setBattleMsLeft] = useState<number>(() => getMsUntilNextDamascusRound());
  const [battleRound, setBattleRound] = useState<BattleRoundState>({
    roundId: getDamascusBattleRoundId(),
    scores: {},
    totalSoldiers: 0,
    recentDrops: [],
  });

  // Programmatic 9:16 Reels Director & Auto-Recorder (Admin Studio + CLI autoshoot)
  const [reelsMode, setReelsMode] = useState(false);
  const [reelPreset, setReelPreset] = useState<ReelPresetId>(() => autoShoot.preset);
  const [reelTriggerSeq, setReelTriggerSeq] = useState(0);
  const [reelTime, setReelTime] = useState<number>(() => autoShoot.initialT);
  const [customReelTimeline, setCustomReelTimeline] = useState<ReelTimelineSpec | null>(null);
  const [reelsFrameGuide, setReelsFrameGuide] = useState(true);
  const [reelsControlsHidden, setReelsControlsHidden] = useState(false);
  const [recordingPct, setRecordingPct] = useState<number | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const activeRecordingRef = useRef<ActiveReelRecording | null>(null);
  const reelEngineApiRef = useRef<{
    seekFrame: (t: number, dur?: number) => void;
    isReady: () => boolean;
  } | null>(null);
  const handleReelEngineReady = useCallback(
    (api: { seekFrame: (t: number, dur?: number) => void; isReady: () => boolean } | null) => {
      reelEngineApiRef.current = api;
    },
    [],
  );

  // Modals & cached user house
  const [showHouseForm, setShowHouseForm] = useState(false);
  const [prefillHandle, setPrefillHandle] = useState('');
  const [showBattleModal, setShowBattleModal] = useState(false);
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
  const isFilmingActive = autoShoot.enabled || (reelsMode && isFirebaseAdmin);
  const shouldLoadBusinesses =
    sceneMode !== 'map' || directoryState.open || isAdminRoute || showHouseForm;

  const handleCanvasRef = useCallback((el: HTMLCanvasElement | null) => {
    canvasElRef.current = el;
  }, []);

  const refreshMapStats = useCallback(async () => {
    const stats = await fetchMapStats();
    if (stats) {
      setMapStats(stats);
      setChunkFallbackToLive(false);
    } else {
      setChunkFallbackToLive(true);
    }
  }, []);

  const loadNeighborhoodChunk = useCallback(async (govId: GovernorateId, hoodId: string) => {
    const chunk = await fetchNeighborhoodHouses(govId, hoodId);
    if (chunk) {
      setChunkHouses(chunk);
      setChunkFallbackToLive(false);
    } else {
      setChunkFallbackToLive(true);
    }
  }, []);

  // Resolve handle for CLI autoshoot=1&preset=house-spotlight&handle=...
  useEffect(() => {
    if (!autoShoot.enabled || !autoShoot.handle) return;
    void searchHousesOnline(autoShoot.handle).then((res) => {
      const target = res.exactMatch || res.results[0];
      if (target) {
        setActiveGovId(target.governorateId);
        setActiveNeighborhoodId(target.neighborhoodId);
        setFocusEntityId(target.id);
        setSceneMode('neighborhood');
        setReelPreset('house-spotlight');
        setReelTriggerSeq((n) => n + 1);
      }
    });
  }, [autoShoot]);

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
    if (sceneMode !== 'map' || isFilmingActive) return;
    const updateClock = () => {
      setBattleMsLeft(getMsUntilNextDamascusRound());
      const currentRound = getDamascusBattleRoundId();
      setBattleRoundId((prev) => (prev === currentRound ? prev : currentRound));
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [sceneMode, isFilmingActive]);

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
    setReelPreset('battle-arena');
    setSceneMode('map');
    setReelsFrameGuide(true);
    setReelsControlsHidden(false);
    setWalkMode(false);
    setInteriorTarget(null);
    setTopMenuOpen(false);
    setSelectedEntity(null);
    setShowBattleModal(false);
    setLeaderboardState((s) => ({ ...s, open: false }));
    setDirectoryState((s) => ({ ...s, open: false }));
    setReelTriggerSeq((n) => n + 1);
  }, [isFirebaseAdmin]);

  const handleExitReelsToAdmin = useCallback(() => {
    activeRecordingRef.current?.stop();
    activeRecordingRef.current = null;
    setRecordingPct(null);
    setReelsMode(false);
    setReelsControlsHidden(false);
    window.history.pushState({}, '', PRIVATE_ADMIN_PATH);
    setIsAdminRoute(true);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3800);
  }, []);

  // Core startup subscriptions (Auth + SiteConfig + Lightweight /api/map-stats)
  useEffect(() => {
    const unsubAuth = subscribeAuth(setUser);
    const unsubCfg = subscribeSiteConfig((cfg) => {
      setSiteConfig(cfg);
      if (!autoShoot.timeOfDay) {
        setTimeOfDay(cfg.defaultTimeOfDay);
      }
    });
    void refreshMapStats();
    const statsPoll = window.setInterval(() => {
      if (!document.hidden && sceneMode === 'map') {
        void refreshMapStats();
      }
    }, 25000);
    return () => {
      unsubAuth();
      unsubCfg();
      window.clearInterval(statsPoll);
    };
  }, [refreshMapStats, autoShoot.timeOfDay, sceneMode]);

  // Live 1-doc subscription to today's Governorates Battle scoreboard
  useEffect(() => {
    const unsubBattle = subscribeBattleRound(battleRoundId, setBattleRound);
    return () => unsubBattle();
  }, [battleRoundId]);

  // True Chunk Loading: load ONLY the active neighborhood's houses when entering a neighborhood
  useEffect(() => {
    if (sceneMode === 'map') return;
    void loadNeighborhoodChunk(activeGovId, activeNeighborhoodId);
  }, [sceneMode, activeGovId, activeNeighborhoodId, loadNeighborhoodChunk]);

  // Full live house subscription ONLY for Admin Portal OR fallback when /api/map-stats is unavailable (e.g. offline/local dev)
  useEffect(() => {
    if (!isAdminSessionActive && !chunkFallbackToLive) return;
    const unsubHouses = subscribePublicHouses(
      (list) => setAdminAllHouses(list),
      (err) => console.error(err),
    );
    return () => unsubHouses();
  }, [isAdminSessionActive, chunkFallbackToLive]);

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

  // Active houses rendered in 3D (chunk-only in neighborhoods for blazing Syrian internet performance!)
  const houses = useMemo(() => {
    const source = isAdminSessionActive || chunkFallbackToLive ? adminAllHouses : chunkHouses;
    const base = [...SEED_HOUSES.filter((h) => !hiddenSet.has(h.id)), ...source];
    if (
      cachedHouse &&
      (sceneMode === 'map' || cachedHouse.neighborhoodId === activeNeighborhoodId) &&
      !base.some((h) => h.id === cachedHouse.id)
    ) {
      base.push(cachedHouse);
    }
    return base;
  }, [
    isAdminSessionActive,
    chunkFallbackToLive,
    adminAllHouses,
    chunkHouses,
    hiddenSet,
    cachedHouse,
    sceneMode,
    activeNeighborhoodId,
  ]);

  const businesses = useMemo(
    () => [...SEED_BUSINESSES.filter((b) => !hiddenSet.has(b.id)), ...dbBusinesses],
    [dbBusinesses, hiddenSet],
  );

  // Combine lightweight server mapStats with fallback live counts when in local dev
  const effectiveHousesByGov = useMemo<Partial<Record<GovernorateId, number>>>(() => {
    if (!chunkFallbackToLive && mapStats.totalHouses > 0) {
      return mapStats.housesByGov;
    }
    const counts: Partial<Record<GovernorateId, number>> = {};
    for (const h of adminAllHouses.length > 0 ? adminAllHouses : houses) {
      counts[h.governorateId] = (counts[h.governorateId] || 0) + 1;
    }
    return counts;
  }, [chunkFallbackToLive, mapStats, adminAllHouses, houses]);

  const totalHousesCount = useMemo(() => {
    if (!chunkFallbackToLive && mapStats.totalHouses > 0) {
      return mapStats.totalHouses;
    }
    return Math.max(adminAllHouses.length, houses.length);
  }, [chunkFallbackToLive, mapStats.totalHouses, adminAllHouses.length, houses.length]);

  const topHousesList = useMemo(() => {
    if (!chunkFallbackToLive && mapStats.topHouses.length > 0) {
      return mapStats.topHouses;
    }
    return adminAllHouses.length > 0 ? adminAllHouses : houses;
  }, [chunkFallbackToLive, mapStats.topHouses, adminAllHouses, houses]);

  const battleStandings = useMemo<GovernorateBattleRow[]>(() => {
    return GOVERNORATES.map((g) => {
      const housesCount = effectiveHousesByGov[g.id] || 0;
      const rallySoldiers = battleRound.scores[g.id] || 0;
      return {
        govId: g.id,
        name: g.name,
        accentColor: g.accentColor,
        housesCount,
        rallySoldiers,
        totalScore: housesCount * 3 + rallySoldiers,
      };
    }).sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.rallySoldiers !== a.rallySoldiers) return b.rallySoldiers - a.rallySoldiers;
      return a.name.localeCompare(b.name, 'ar');
    });
  }, [effectiveHousesByGov, battleRound.scores]);

  const leadingGovRow = battleStandings[0]?.totalScore > 0 ? battleStandings[0] : null;
  const leadingGovId: GovernorateId | null = leadingGovRow ? leadingGovRow.govId : null;

  const activeGov = useMemo(() => getGovernorateById(activeGovId), [activeGovId]);
  const activeNeighborhood = useMemo(
    () => getNeighborhoodById(activeGovId, activeNeighborhoodId),
    [activeGovId, activeNeighborhoodId],
  );
  const activeNeighborhoodLabel =
    siteConfig.neighborhoodNames[activeNeighborhood.id] || activeNeighborhood.name;

  const activeReelTimeline = useMemo<ReelTimelineSpec>(() => {
    if (customReelTimeline) return customReelTimeline;
    const leadName = leadingGovRow?.name || activeGov.name;
    const runnerName =
      battleStandings.find((r) => r.name !== leadName)?.name ||
      (activeGovId === 'damascus' ? 'حلب' : 'دمشق');
    const effectiveHouses =
      autoShoot.countOverride !== null ? autoShoot.countOverride : Math.max(totalHousesCount, houses.length);
    const effectiveSoldiers =
      autoShoot.countOverride !== null
        ? autoShoot.countOverride
        : Math.max(battleRound.totalSoldiers, battleStandings.reduce((s, r) => s + r.totalScore, 0));
    return buildDefaultReelTimeline({
      preset: reelPreset,
      duration: autoShoot.durationSec,
      officialHandle: siteConfig.officialInstagram,
      leadingGovName: leadName,
      runnerUpGovName: runnerName,
      activeGovName: activeGov.name,
      neighborhoodName: activeNeighborhoodLabel,
      totalHouses: effectiveHouses,
      totalSoldiers: effectiveSoldiers,
      focusHandle: autoShoot.handle,
      breaking: autoShoot.breaking,
    });
  }, [
    customReelTimeline,
    leadingGovRow,
    activeGov,
    activeGovId,
    battleStandings,
    autoShoot.countOverride,
    autoShoot.durationSec,
    autoShoot.handle,
    autoShoot.breaking,
    totalHousesCount,
    houses.length,
    battleRound.totalSoldiers,
    reelPreset,
    siteConfig.officialInstagram,
    activeNeighborhoodLabel,
  ]);

  const activeReelDurationRef = useRef(activeReelTimeline.duration);
  activeReelDurationRef.current = activeReelTimeline.duration;

  useEffect(() => {
    if (!autoShoot.enabled) return;
    const w = window as unknown as {
      DUR?: number;
      ready?: boolean;
      seek?: (t: number) => void;
      setReelTimeline?: (spec: ReelTimelineSpec) => void;
      isReelSceneReady?: () => boolean;
    };
    w.DUR = activeReelTimeline.duration;
    w.seek = (t: number) => {
      const safeT = Math.max(0, Number.isFinite(t) ? t : 0);
      flushSync(() => {
        setReelTime(safeT);
      });
      reelEngineApiRef.current?.seekFrame(safeT, activeReelDurationRef.current);
    };
    w.setReelTimeline = (spec: ReelTimelineSpec) => {
      const dur = Math.max(4, Math.min(60, Number(spec?.duration) || 22));
      const normalized = { ...spec, duration: dur };
      activeReelDurationRef.current = dur;
      w.DUR = dur;
      flushSync(() => {
        setCustomReelTimeline(normalized);
      });
    };
    w.isReelSceneReady = () => Boolean(reelEngineApiRef.current?.isReady());

    // Sync window.ready once the 3D scene & fonts are mounted
    let cancelled = false;
    const checkReady = () => {
      if (cancelled) return;
      if (reelEngineApiRef.current?.isReady()) {
        w.ready = true;
        if (autoShoot.seekMode) {
          reelEngineApiRef.current.seekFrame(autoShoot.initialT, activeReelDurationRef.current);
        }
      } else {
        window.setTimeout(checkReady, 80);
      }
    };
    checkReady();
    return () => {
      cancelled = true;
    };
  }, [autoShoot.enabled, autoShoot.seekMode, autoShoot.initialT, activeReelTimeline.duration]);

  const handleDropSoldier = useCallback(
    async (govId: GovernorateId, actorName?: string) => {
      const updated = await dropBattleSoldier(govId, actorName || cachedHouse?.instagramHandle);
      setBattleRound(updated);
      showToast(`🔥 نزل جندي جديد لمحافظة ${getGovernorateById(govId).name} بساحة المعركة!`);
    },
    [cachedHouse?.instagramHandle, showToast],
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
            text: `تعال زور ${title} بسوريتنا 3D!`,
            url: shareUrl,
          });
          return;
        }
      } catch {
        // Fallback to clipboard
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('انتسخ الرابط المباشر! ابعتو لرفقاتك ع الواتساب والستوري.');
      } catch {
        showToast(shareUrl);
      }
    },
    [siteConfig.siteTitle, showToast],
  );

  // Auto-open deep-linked house or business once its chunk arrives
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

  const persistAndFocusBuiltHouse = useCallback(
    (built: HouseRecord, toastMessage: string) => {
      setCachedHouse(built);
      setChunkHouses((prev) => (prev.some((h) => h.id === built.id) ? prev : [...prev, built]));
      try {
        localStorage.setItem(USER_HOUSE_CACHE_KEY, JSON.stringify(built));
        localStorage.setItem('syria3d_built_house', '1');
      } catch {
        // Ignore storage errors
      }
      setActiveGovId(built.governorateId);
      setActiveNeighborhoodId(built.neighborhoodId);
      setInteriorTarget(null);
      setWalkMode(true);
      setSceneMode('neighborhood');
      setFocusEntityId(built.id);
      void refreshMapStats();
      void loadNeighborhoodChunk(built.governorateId, built.neighborhoodId);
      showToast(toastMessage);
    },
    [refreshMapStats, loadNeighborhoodChunk, showToast],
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
    const result = await createFollowerHouse({ ...data, plotIndex });
    soundEngine.playSuccessChime();
    const cleanHandle = data.instagramHandle.trim().replace(/^@+/, '').slice(0, 40);
    const formattedHandle = `@${cleanHandle}`;
    const builtHouse: HouseRecord = result.house || {
      id: result.id,
      ownerUid: `handle_${cleanHandle.toLowerCase()}`,
      instagramHandle: formattedHandle,
      governorateId: data.governorateId,
      neighborhoodId: data.neighborhoodId,
      style: data.style,
      accentColor: data.accentColor,
      floors: Math.max(1, Math.min(4, data.floors)),
      plotIndex,
      welcomeNote: data.welcomeNote,
      followerConfirmed: true,
      isPublic: true,
    };
    persistAndFocusBuiltHouse(
      builtHouse,
      result.alreadyExisted
        ? `بيتك (${builtHouse.instagramHandle}) كان مبني وجاهز! طرنا فيه مباشرة على باب بيتك.`
        : `مبروك! انبنى بيتك (${builtHouse.instagramHandle}) في ${getGovernorateById(builtHouse.governorateId).name} ونزل +3 جنود لمحافظتك!`,
    );
  };

  // 1-Tap Auto-Build straight from "دوّر ع بيتك" when handle is verified in Google Sheet!
  const handleAutoClaimHouse = useCallback(
    async (cleanHandle: string, govId: GovernorateId) => {
      const gov = getGovernorateById(govId);
      const hood = gov.neighborhoods[Math.floor(Math.random() * gov.neighborhoods.length)] || gov.neighborhoods[0];
      const styles: HouseStyle[] = ['damascene', 'aleppine', 'coastal', 'modern'];
      const colors = ['#e2a84b', '#d97b43', '#38bdf8', '#4ade80', '#f43f5e'];
      const style = styles[cleanHandle.length % styles.length];
      const accentColor = colors[cleanHandle.charCodeAt(0) % colors.length];
      const result = await createFollowerHouse({
        instagramHandle: `@${cleanHandle}`,
        governorateId: govId,
        neighborhoodId: hood.id,
        style,
        accentColor,
        floors: 2,
        plotIndex: 0,
      });
      soundEngine.playSuccessChime();
      setLeaderboardState((s) => ({ ...s, open: false }));
      const builtHouse: HouseRecord = result.house || {
        id: result.id,
        ownerUid: `handle_${cleanHandle.toLowerCase()}`,
        instagramHandle: `@${cleanHandle}`,
        governorateId: govId,
        neighborhoodId: hood.id,
        style,
        accentColor,
        floors: 2,
        plotIndex: 0,
        followerConfirmed: true,
        isPublic: true,
      };
      persistAndFocusBuiltHouse(
        builtHouse,
        `🎉 انبنى بيتك (${builtHouse.instagramHandle}) تلقائياً بـ ${gov.name} ونزل +3 جنود لمحافظتك!`,
      );
    },
    [persistAndFocusBuiltHouse],
  );

  const handleHouseProtected = useCallback((houseId: string, ownerUid: string) => {
    setChunkHouses((prev) => prev.map((h) => (h.id === houseId ? { ...h, ownerUid } : h)));
    setCachedHouse((prev) => {
      if (!prev || prev.id !== houseId) return prev;
      const updated = { ...prev, ownerUid };
      try {
        localStorage.setItem(USER_HOUSE_CACHE_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
    setSelectedEntity((prev) =>
      prev && prev.kind === 'house' && prev.data.id === houseId
        ? { kind: 'house', data: { ...prev.data, ownerUid } }
        : prev,
    );
  }, []);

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
    paymentMethod: PaymentMethod;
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
    showToast(`تم اعتماد "${data.name}" وبناء محله ثلاثي الأبعاد داخل الحي!`);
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
        const h = houses.find((x) => x.id === id) || topHousesList.find((x) => x.id === id);
        if (h) setSelectedEntity({ kind: 'house', data: h });
      } else {
        const b = businesses.find((x) => x.id === id);
        if (b) handleOpenBusiness(b);
      }
    },
    [houses, topHousesList, businesses, handleOpenBusiness],
  );

  const handleFlyToHouse = useCallback(
    (house: HouseRecord) => {
      setLeaderboardState((s) => ({ ...s, open: false }));
      setChunkHouses((prev) => (prev.some((h) => h.id === house.id) ? prev : [...prev, house]));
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
      void refreshMapStats();
      showToast(kind === 'house' ? 'تم حذف البيت.' : 'تم حذف المحل التجاري.');
    }
  };

  const handleStartAutoRecordReel = useCallback(async () => {
    if (recordingPct !== null) {
      activeRecordingRef.current?.stop();
      return;
    }
    const canvas = canvasElRef.current;
    if (!canvas || !isBrowserReelRecordingSupported()) {
      showToast('المتصفح الحالي ما بيدعم التسجيل المباشر. استخدم سكربت npm run reel:record أو تصوير الشاشة.');
      return;
    }

    setReelTriggerSeq((n) => n + 1);
    const focusedHouse =
      houses.find((h) => h.id === focusEntityId) || topHousesList[0] || null;
    const headline =
      reelPreset === 'battle-arena'
        ? leadingGovRow
          ? `⚔️ معركة المحافظات · المتصدّرة ${leadingGovRow.name}`
          : '⚔️ معركة المحافظات السورية الحية'
        : reelPreset === 'house-spotlight' && focusedHouse
          ? `🏠 بيت ${focusedHouse.instagramHandle}`
          : `✨ جولة في ${activeGov.name} · حي ${activeNeighborhoodLabel}`;
    const subline =
      reelPreset === 'battle-arena'
        ? `${totalHousesCount} بيت سوري · ${battleRound.totalSoldiers} جندي اليوم`
        : reelPreset === 'house-spotlight' && focusedHouse
          ? `${getGovernorateById(focusedHouse.governorateId).name} · حي ${getNeighborhoodById(focusedHouse.governorateId, focusedHouse.neighborhoodId).name}`
          : `${activeGov.landmarkName} · سوريتنا 3D`;

    try {
      setRecordingPct(0);
      const rec = startAutomated916ReelRecording(
        canvas,
        {
          preset: reelPreset,
          headline,
          subline,
          officialHandle: siteConfig.officialInstagram,
          durationSec: 12,
        },
        (pct) => setRecordingPct(pct),
      );
      activeRecordingRef.current = rec;
      const blob = await rec.finished;
      triggerBlobDownload(blob, `syria3d-reel-${reelPreset}-${Date.now()}.webm`);
      soundEngine.playSuccessChime();
      showToast('تم تسجيل وتنزيل فيديو الريل 9:16 بنجاح! 🎬');
    } catch (err) {
      console.error(err);
      showToast('تعذّر تسجيل الفيديو في هذا المتصفح.');
    } finally {
      activeRecordingRef.current = null;
      setRecordingPct(null);
    }
  }, [
    recordingPct,
    reelPreset,
    houses,
    focusEntityId,
    topHousesList,
    leadingGovRow,
    activeGov,
    activeNeighborhoodLabel,
    totalHousesCount,
    battleRound.totalSoldiers,
    siteConfig.officialInstagram,
    showToast,
  ]);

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

  const toggleDayNight = () => {
    soundEngine.playUiClick();
    setTimeOfDay((t) => (t === 'night' ? 'day' : 'night'));
  };

  const showJoystick =
    !isFilmingActive && (sceneMode === 'interior' || (sceneMode === 'neighborhood' && walkMode));

  if (isAdminRoute) {
    return (
      <div className="h-[100dvh] max-h-[100dvh] w-screen overflow-hidden bg-[#0b1220]" dir="rtl">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-sm font-bold text-amber-300">
              عم نفتح لوحة التحكم...
            </div>
          }
        >
          <AdminPortalPage
            user={user}
            siteConfig={siteConfig}
            houses={adminAllHouses}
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

  const cleanOfficialIg = siteConfig.officialInstagram.replace(/^@/, '').trim() || 'Syria3d.sy';

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#0b1220] text-[#f5f2eb]" dir="rtl">
      {/* Unobstructed Full-Viewport 3D Scene (Full crisp graphics quality, zero Lite Mode downgrade) */}
      <Syria3DViewport
        sceneMode={sceneMode}
        activeGovId={activeGovId}
        activeNeighborhoodId={activeNeighborhoodId}
        houses={houses}
        businesses={businesses}
        timeOfDay={timeOfDay}
        walkMode={walkMode}
        leadingGovId={leadingGovId}
        govHouseCounts={effectiveHousesByGov}
        govBattleScores={battleRound.scores}
        reelsMode={isFilmingActive}
        reelPreset={reelPreset}
        reelTriggerSeq={reelTriggerSeq}
        reelSeekMode={autoShoot.seekMode}
        reelDurationSec={activeReelTimeline.duration}
        onReelEngineReady={handleReelEngineReady}
        canvasRefCallback={handleCanvasRef}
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

      {/* Deterministic Instagram 9:16 Safe-Zone Broadcast Overlay (?autoshoot=1) */}
      {autoShoot.enabled && (
        <ReelBroadcastOverlay
          currentTime={reelTime}
          timeline={activeReelTimeline}
          nocap={autoShoot.nocap}
        />
      )}

      {/* Live Interactive Mini-Map inside Neighborhood */}
      {!isFilmingActive && sceneMode === 'neighborhood' && miniMapLayout && (
        <Suspense fallback={null}>
          <NeighborhoodMiniMap
            layout={miniMapLayout}
            playerPoseRef={playerPoseRef}
            neighborhoodLabel={activeNeighborhoodLabel}
            onSelectMarker={handleSelectMiniMapMarker}
          />
        </Suspense>
      )}

      {/* Responsive Top Bar — Hidden on Syria Map landing screen and Filming mode */}
      {!isFilmingActive && sceneMode !== 'map' && (
        <header className="pointer-events-auto absolute top-0 right-0 left-0 z-30 flex h-13 items-center justify-between gap-1.5 border-b border-white/10 bg-[#0e141d]/95 px-2.5 pt-[env(safe-area-inset-top)] sm:h-14 sm:gap-5 sm:px-6">
          <button
            type="button"
            onClick={() => {
              soundEngine.playWhoosh();
              setInteriorTarget(null);
              setFocusEntityId(null);
              setSceneMode('map');
              setTopMenuOpen(false);
            }}
            className="font-display max-w-[115px] truncate text-sm font-extrabold tracking-tight text-amber-400 whitespace-nowrap shrink-0 sm:max-w-none sm:text-lg"
          >
            {siteConfig.siteTitle}
          </button>

          {/* Desktop Nav Links */}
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
              <span>معركة المحافظات</span>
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
              <span>دوّر ع بيتك</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setDirectoryState({ open: true, tab: 'businesses' });
                setTopMenuOpen(false);
              }}
              className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Store className="h-3.5 w-3.5 text-emerald-300" />
              <span>محلات الحي</span>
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

          {/* Controls Zone */}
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
              aria-label="رجوع لخريطة سوريا"
              className="flex min-h-[38px] items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 hover:text-white whitespace-nowrap"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              <span>خريطة سوريا</span>
            </button>

            <button
              type="button"
              onClick={toggleDayNight}
              aria-label={timeOfDay === 'night' ? 'الوضع النهاري' : 'الوضع الليلي'}
              title={timeOfDay === 'night' ? 'حوّل للنهار' : 'حوّل لليل'}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-white/15 bg-[#18212e] text-amber-300 hover:border-amber-400 hover:text-white"
            >
              {timeOfDay === 'night' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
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
              aria-label="دوّر ع بيتك"
              title="دوّر ع بيتك"
              className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-white/15 bg-[#18212e] text-slate-200 hover:text-white"
            >
              <Search className="h-4 w-4" />
            </button>
          </div>
        </header>
      )}

      {/* Top Dropdown Controls Drawer (Only inside neighborhood/interior) */}
      {!isFilmingActive && sceneMode !== 'map' && topMenuOpen && (
        <div className="custom-scroll pointer-events-auto absolute top-14 right-2 left-2 z-30 max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-2xl border border-white/15 bg-[#0e141d]/95 p-3 shadow-2xl sm:top-16 sm:right-auto sm:left-6 sm:w-[400px] sm:p-4">
          <div className="space-y-3">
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
                <span>معركة المحافظات</span>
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
                <Search className="h-3.5 w-3.5 text-amber-300" />
                <span>دوّر ع بيتك</span>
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
                <Store className="h-3.5 w-3.5 text-emerald-300" />
                <span>محلات الحي</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setLeaderboardState({ open: true, tab: 'howto' });
                  setTopMenuOpen(false);
                }}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#18212e] px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400"
              >
                <HelpCircle className="h-3.5 w-3.5 text-sky-300" />
                <span>كيف يطلع بيتي؟</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">المحافظة</label>
                <select
                  aria-label="اختار المحافظة"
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
                  aria-label="اختار الحي"
                  value={activeNeighborhoodId}
                  onChange={(e) => handleSelectNeighborhood(activeGovId, e.target.value)}
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#18212e] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
                >
                  {activeGov.neighborhoods.map((n) => {
                    const hoodHouseCount = mapStats.housesByHood[n.id] || 0;
                    return (
                      <option key={n.id} value={n.id}>
                        حي {siteConfig.neighborhoodNames[n.id] || n.name}
                        {hoodHouseCount > 0 ? ` (${hoodHouseCount} بيت)` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div>
              <div className="mb-1 text-[11px] font-semibold text-slate-400">طريقة التجوّل</div>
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
                  مشي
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
                  setPrefillHandle('');
                  setShowHouseForm(true);
                  setTopMenuOpen(false);
                }}
                className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 whitespace-nowrap"
              >
                <Home className="h-3.5 w-3.5" />
                {cachedHouse ? 'ابني بيت تاني' : 'ابني بيتي'}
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
                رجّع الكاميرا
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
                    روح ع بيتي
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

      {/* Syria 3D Map Landing Screen HUD (100% Syrian Dialect, Zero Paid Shop, Zero Public Admin) */}
      {!isFilmingActive && sceneMode === 'map' && (
        <div className="pointer-events-none absolute top-[max(0.7rem,env(safe-area-inset-top))] right-2.5 left-2.5 z-20 flex flex-col items-center gap-1.5 sm:right-6 sm:left-6 sm:gap-2">
          {/* Primary Row: Live Governorates Battle Pill + Live House Counter */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setShowBattleModal(true);
              }}
              className="flex min-h-[38px] items-center gap-2 rounded-full border border-amber-400/65 bg-[#0e141d]/95 px-3.5 py-1.5 text-xs font-extrabold text-amber-200 shadow-2xl transition-colors hover:border-amber-300 hover:bg-[#18212e]"
            >
              {leadingGovRow ? (
                <>
                  <Crown className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>المتصدّرة: {leadingGovRow.name}</span>
                </>
              ) : (
                <>
                  <Swords className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>معركة المحافظات الحية</span>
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
              <span>{totalHousesCount.toLocaleString('en-US')} بيت</span>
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
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-amber-400/45 bg-[#0e141d]/92 px-3 py-1 text-[11px] font-extrabold text-amber-200 shadow-lg hover:border-amber-300 hover:bg-[#18212e] sm:text-xs"
            >
              <Search className="h-3.5 w-3.5 text-amber-300" />
              <span>دوّر ع بيتك</span>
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
                setLeaderboardState({ open: true, tab: 'howto' });
              }}
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-[#0e141d]/90 px-2.5 py-1 text-[11px] font-bold text-slate-100 shadow-lg hover:border-amber-400/60 hover:bg-[#18212e] sm:px-3 sm:text-xs"
            >
              <HelpCircle className="h-3.5 w-3.5 text-sky-300" />
              <span>كيف يطلع بيتي؟</span>
            </button>

            <button
              type="button"
              onClick={toggleDayNight}
              aria-label={timeOfDay === 'night' ? 'الوضع النهاري' : 'الوضع الليلي'}
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-[#0e141d]/90 px-2.5 py-1 text-[11px] font-bold text-amber-200 shadow-lg hover:border-amber-400/60 hover:bg-[#18212e] sm:px-3 sm:text-xs"
            >
              {timeOfDay === 'night' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-300" />
                  <span>نهار</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-sky-300" />
                  <span>ليل</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setDirectoryState({ open: true, tab: 'all' });
              }}
              aria-label="المحلات والأحياء"
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-[#0e141d]/90 px-2.5 py-1 text-[11px] font-semibold text-slate-300 shadow-lg hover:border-amber-400/50 hover:bg-[#18212e] hover:text-white sm:px-3 sm:text-xs"
            >
              <Store className="h-3.5 w-3.5 text-emerald-300" />
              <span>المحلات والأحياء</span>
            </button>
          </div>

          <div className="max-w-full truncate px-2 text-center text-[11px] font-semibold text-white/95 drop-shadow sm:text-xs">
            {cachedHouse
              ? `أهلاً برجعتك! بيتك (${cachedHouse.instagramHandle}) محفوظ بمحافظة ${getGovernorateById(cachedHouse.governorateId).name}`
              : `${siteConfig.mapBannerText} · وين ما كنت بسوريا أو بالغربة`}
          </div>
        </div>
      )}

      {/* Offline Status Pill */}
      {!isFilmingActive && isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-amber-400/40 bg-[#121923]/95 px-3.5 py-1.5 text-[11px] font-bold text-amber-300 shadow-xl"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>النت مقطوع · عم تتصفح النسخة المحفوظة</span>
        </div>
      )}

      {/* Quiet Context Header Strip (Neighborhood & Interior only) */}
      {!isFilmingActive && sceneMode !== 'map' && (
        <div className="pointer-events-none absolute top-14 right-3 left-3 z-10 flex flex-col gap-1 pt-1.5 sm:top-16 sm:right-6 sm:left-6">
          <div className="truncate text-[11px] font-semibold text-white drop-shadow sm:text-xs">
            {sceneMode === 'neighborhood' && (() => {
              const count = houses.filter(
                (h) => h.governorateId === activeGovId && h.neighborhoodId === activeNeighborhoodId,
              ).length;
              return `${activeGov.name} · حي ${activeNeighborhoodLabel} (${count > 0 ? `${count} بيت بهالحي` : 'جاهز للبيوت الأولى'}) · اسحب لتتلفت حولك`;
            })()}
            {sceneMode === 'interior' && `جوا البيت · اسحب لتتلفت وتحرّك بالجويستيك أو WASD`}
          </div>
          {siteConfig.announcementText && (
            <div className="truncate text-[11px] font-semibold text-amber-300 drop-shadow">
              {siteConfig.announcementText}
            </div>
          )}
        </div>
      )}

      {/* Quick Camera & Mode Controls (Bottom-Left) */}
      {!isFilmingActive && (
        <div className="pointer-events-auto fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(0.85rem,env(safe-area-inset-left))] z-20 flex flex-col items-start gap-2 sm:bottom-6 sm:left-6">
          {sceneMode === 'neighborhood' && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setWalkMode((w) => !w);
              }}
              aria-label={walkMode ? 'تحليق حر' : 'مشي بالحي'}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-400/50 bg-[#0e141d]/95 px-3 py-1.5 text-xs font-bold text-amber-300 shadow-xl hover:border-amber-400 hover:bg-[#18212e] hover:text-white"
            >
              {walkMode ? <Eye className="h-4 w-4 shrink-0" /> : <Footprints className="h-4 w-4 shrink-0" />}
              <span>{walkMode ? 'تحليق حر' : 'مشي بالحي'}</span>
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
              <span className="truncate">فوت ع: {nearbyEntity.label}</span>
            </button>
          )}

          {sceneMode === 'interior' && (
            <button
              type="button"
              onClick={handleExitInterior}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-300/40 bg-[#0e141d]/95 px-3.5 py-2 text-xs font-bold text-amber-300 shadow-lg hover:bg-[#1a2330]"
            >
              <DoorClosed className="h-4 w-4" />
              اطلع ع الحارة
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

      {/* Admin-Only Programmatic 9:16 Reels Director & Auto-Recorder Studio */}
      {!autoShoot.enabled && reelsMode && isFirebaseAdmin && (
        <>
          {reelsFrameGuide && (
            <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center p-2">
              <div className="relative aspect-[9/16] h-[94dvh] max-w-[94vw] rounded-2xl border-2 border-dashed border-amber-400/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)]">
                <div className="absolute top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/65 px-3 py-1 text-[11px] font-bold text-amber-300">
                  9:16 Auto-Reel · @{cleanOfficialIg}
                </div>
              </div>
            </div>
          )}

          {reelsControlsHidden ? (
            <button
              type="button"
              onClick={() => setReelsControlsHidden(false)}
              className="pointer-events-auto fixed top-3 right-3 z-40 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1.5 text-[11px] font-semibold text-white/75 opacity-45 transition-opacity hover:opacity-100"
            >
              <Clapperboard className="h-3.5 w-3.5" />
              <span>إظهار أدوات التصوير (Esc)</span>
            </button>
          ) : (
            <div className="pointer-events-auto fixed bottom-4 left-1/2 z-40 flex w-[95vw] max-w-4xl -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-fuchsia-400/45 bg-[#0e141d]/95 p-2.5 text-xs shadow-2xl">
              <span className="flex items-center gap-1 rounded-lg bg-fuchsia-500/20 px-2.5 py-1 font-bold text-fuchsia-200">
                <Clapperboard className="h-3.5 w-3.5" />
                استوديو الريلز 9:16
              </span>

              {/* Preset 1: Battle Arena Map Dive */}
              <button
                type="button"
                onClick={() => {
                  setReelPreset('battle-arena');
                  setInteriorTarget(null);
                  setFocusEntityId(null);
                  setWalkMode(false);
                  setSceneMode('map');
                  setReelTriggerSeq((n) => n + 1);
                }}
                className={`rounded-lg px-2.5 py-1.5 font-semibold ${
                  reelPreset === 'battle-arena' && sceneMode === 'map'
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-white/15 bg-[#18212e] text-slate-200'
                }`}
              >
                ⚔️ ريل المعركة
              </button>

              {/* Preset 2: House Spotlight */}
              {topHousesList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const targetHouse = topHousesList[0];
                    setReelPreset('house-spotlight');
                    setActiveGovId(targetHouse.governorateId);
                    setActiveNeighborhoodId(targetHouse.neighborhoodId);
                    setInteriorTarget(null);
                    setFocusEntityId(targetHouse.id);
                    setWalkMode(false);
                    setSceneMode('neighborhood');
                    setReelTriggerSeq((n) => n + 1);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 font-semibold ${
                    reelPreset === 'house-spotlight' && sceneMode === 'neighborhood'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'border border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                  }`}
                >
                  🏠 ريل بيت ({topHousesList[0].instagramHandle})
                </button>
              )}

              {/* Preset 3: Leading Governorate Tour */}
              <button
                type="button"
                onClick={() => {
                  const targetGov = leadingGovId || activeGovId;
                  const gov = getGovernorateById(targetGov);
                  setReelPreset('neighborhood-tour');
                  setActiveGovId(targetGov);
                  setActiveNeighborhoodId(gov.neighborhoods[0].id);
                  setInteriorTarget(null);
                  setFocusEntityId(null);
                  setWalkMode(false);
                  setSceneMode('neighborhood');
                  setReelTriggerSeq((n) => n + 1);
                }}
                className={`rounded-lg px-2.5 py-1.5 font-semibold ${
                  reelPreset === 'neighborhood-tour' && sceneMode === 'neighborhood'
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-amber-400/40 bg-amber-500/15 text-amber-200'
                }`}
              >
                ✨ جولة المحافظة المتصدّرة
              </button>

              {/* 1-Click Automated 9:16 Video Recorder */}
              <button
                type="button"
                onClick={() => void handleStartAutoRecordReel()}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-extrabold shadow-lg ${
                  recordingPct !== null
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white hover:opacity-95'
                }`}
              >
                {recordingPct !== null ? (
                  <>
                    <Square className="h-3.5 w-3.5" />
                    <span>إيقاف ({recordingPct}%)</span>
                  </>
                ) : (
                  <>
                    <CircleDot className="h-3.5 w-3.5" />
                    <span>سجّل ونزّل ريل 9:16 (12ث)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={toggleDayNight}
                className="rounded-lg border border-white/15 bg-[#18212e] px-2.5 py-1.5 font-semibold text-slate-200 hover:border-amber-400"
              >
                {timeOfDay === 'night' ? '🌙 ليل' : '☀️ نهار'}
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
                <span>إخفاء</span>
              </button>

              <button
                type="button"
                onClick={handleExitReelsToAdmin}
                className="flex items-center gap-1 rounded-lg bg-slate-700 px-3 py-1.5 font-bold text-white hover:bg-slate-600"
              >
                <X className="h-3.5 w-3.5" />
                <span>رجوع للأدمن</span>
              </button>
            </div>
          )}
        </>
      )}

      {/* Toast Notification */}
      {!autoShoot.enabled && toastMsg && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-50 w-[90vw] max-w-md -translate-x-1/2 rounded-xl border border-amber-400/40 bg-[#121923] px-4 py-2.5 text-center text-xs font-semibold text-amber-300 shadow-2xl sm:top-20 sm:text-sm">
          {toastMsg}
        </div>
      )}

      {/* Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        {showHouseForm && (
          <OnboardingModal
            isOpen={showHouseForm}
            initialGovId={activeGovId}
            initialNeighborhoodId={activeNeighborhoodId}
            initialHandle={prefillHandle}
            officialInstagram={siteConfig.officialInstagram}
            onClose={() => setShowHouseForm(false)}
            onSubmitHouse={handleBuildFollowerHouse}
          />
        )}

        {showBattleModal && (
          <GovernorateBattleModal
            isOpen={showBattleModal}
            roundId={battleRoundId}
            standings={battleStandings}
            recentDrops={battleRound.recentDrops}
            totalSoldiers={battleRound.totalSoldiers}
            defaultActorName={cachedHouse?.instagramHandle}
            officialInstagram={siteConfig.officialInstagram}
            onDropSoldier={handleDropSoldier}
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
            topHouses={topHousesList}
            totalHousesCount={totalHousesCount}
            battleStandings={battleStandings}
            officialInstagram={siteConfig.officialInstagram}
            onFlyToHouse={handleFlyToHouse}
            onEnterGovernorate={(govId) => {
              setLeaderboardState((s) => ({ ...s, open: false }));
              handleSelectGovernorate(govId);
            }}
            onAutoClaimHouse={handleAutoClaimHouse}
            onOpenBuildHouse={(handle) => {
              setLeaderboardState((s) => ({ ...s, open: false }));
              setPrefillHandle(handle || '');
              setShowHouseForm(true);
            }}
            onClose={() => setLeaderboardState((s) => ({ ...s, open: false }))}
          />
        )}

        {selectedEntity && (
          <EntityInspectorModal
            selected={selectedEntity}
            user={user}
            onClose={() => setSelectedEntity(null)}
            onEnterInterior={handleEnterInterior}
            onShareEntity={handleShareEntity}
            onHouseProtected={handleHouseProtected}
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
            houses={topHousesList}
            businesses={businesses}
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
