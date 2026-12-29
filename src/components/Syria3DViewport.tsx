import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  getGovernorateById,
  type BusinessRecord,
  type GovernorateId,
  type HouseRecord,
  type ReelPresetId,
  type TimeOfDay,
} from '../data/syriaData';
import { buildSyriaMapScene, type SyriaMapHandle } from '../three/syriaMapBuilder';
import type {
  CollisionWorld,
  InteriorHandle,
  NeighborhoodHandle,
} from '../three/neighborhoodBuilder';
import {
  animateHumanCharacter,
  createHumanCharacter,
  type HumanCharacterHandle,
} from '../three/humanCharacter';
import { soundEngine } from '../utils/soundEffects';

let neighborhoodBuilderPromise: Promise<typeof import('../three/neighborhoodBuilder')> | null = null;
let cachedNeighborhoodBuilder: typeof import('../three/neighborhoodBuilder') | null = null;

function loadNeighborhoodBuilder(): Promise<typeof import('../three/neighborhoodBuilder')> {
  if (!neighborhoodBuilderPromise) {
    neighborhoodBuilderPromise = import('../three/neighborhoodBuilder').then((mod) => {
      cachedNeighborhoodBuilder = mod;
      return mod;
    });
  }
  return neighborhoodBuilderPromise;
}

export type SceneMode = 'map' | 'neighborhood' | 'interior';

export interface SelectedInteriorTarget {
  kind: 'house' | 'business';
  id: string;
}

export interface NearbyEntityHint {
  id: string;
  kind: 'house' | 'business';
  label: string;
}

export interface MiniMapMarker {
  id: string;
  kind: 'house' | 'business';
  label: string;
  x: number;
  z: number;
}

export interface MiniMapLayout {
  halfSpan: number;
  markers: MiniMapMarker[];
}

export interface PlayerPose {
  x: number;
  z: number;
  yaw: number;
  walking: boolean;
}

interface Syria3DViewportProps {
  sceneMode: SceneMode;
  activeGovId: GovernorateId;
  activeNeighborhoodId: string;
  houses: HouseRecord[];
  businesses: BusinessRecord[];
  timeOfDay: TimeOfDay;
  walkMode: boolean;
  leadingGovId?: GovernorateId | null;
  govHouseCounts?: Partial<Record<GovernorateId, number>>;
  govBattleScores?: Partial<Record<GovernorateId, number>>;
  reelsMode?: boolean;
  reelPreset?: ReelPresetId | null;
  reelTriggerSeq?: number;
  reelSeekMode?: boolean;
  reelDurationSec?: number;
  onReelEngineReady?: (
    api: { seekFrame: (t: number, dur?: number) => void; isReady: () => boolean } | null,
  ) => void;
  canvasRefCallback?: (canvas: HTMLCanvasElement | null) => void;
  interiorTarget: SelectedInteriorTarget | null;
  focusEntityId: string | null;
  resetCameraSignal?: number;
  zoomActionSignal?: { dir: -1 | 1; seq: number } | null;
  jumpSignal?: number;
  governorateSubtitles?: Partial<Record<GovernorateId, string>>;
  onSelectGovernorate: (govId: GovernorateId) => void;
  onSelectHouse: (house: HouseRecord) => void;
  onSelectBusiness: (biz: BusinessRecord) => void;
  onNearbyChange?: (nearby: NearbyEntityHint | null) => void;
  onMiniMapLayoutChange?: (layout: MiniMapLayout | null) => void;
  playerPoseRef?: React.MutableRefObject<PlayerPose>;
  walkJoystickRef: React.MutableRefObject<{ forward: number; right: number }>;
}

const _moveVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();

const DEFAULT_PITCH = 0.34;
const MIN_PITCH = -0.38;
const MAX_PITCH = 1.12;

const TIME_PALETTES: Record<
  TimeOfDay,
  { sky: number; fog: number; sunColor: number; sunInt: number; hemiSky: number; hemiGround: number; hemiInt: number }
> = {
  day: {
    sky: 0x9ec9eb,
    fog: 0x9ec9eb,
    sunColor: 0xfff3db,
    sunInt: 2.1,
    hemiSky: 0xbadfff,
    hemiGround: 0x7a654a,
    hemiInt: 0.75,
  },
  sunset: {
    sky: 0xd98a5f,
    fog: 0xd98a5f,
    sunColor: 0xff9e5e,
    sunInt: 1.7,
    hemiSky: 0xf4a982,
    hemiGround: 0x453028,
    hemiInt: 0.65,
  },
  night: {
    sky: 0x0b1220,
    fog: 0x0b1220,
    sunColor: 0x8fb3e8,
    sunInt: 0.55,
    hemiSky: 0x223656,
    hemiGround: 0x11151d,
    hemiInt: 0.45,
  },
};

const _resolvedPos = { x: 0, z: 0 };
const AVATAR_RADIUS = 0.52;

function hashColliderCell(cx: number, cz: number): number {
  return ((cx + 512) << 12) | (cz + 512);
}

function pushOutBox(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  radius: number,
) {
  const px = _resolvedPos.x;
  const pz = _resolvedPos.z;
  const closestX = px < minX ? minX : px > maxX ? maxX : px;
  const closestZ = pz < minZ ? minZ : pz > maxZ ? maxZ : pz;
  const dx = px - closestX;
  const dz = pz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) return;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const pen = radius - dist;
    _resolvedPos.x = px + (dx / dist) * pen;
    _resolvedPos.z = pz + (dz / dist) * pen;
  } else {
    // Deep overlap: push out along nearest box face
    const dLeft = px - minX;
    const dRight = maxX - px;
    const dTop = pz - minZ;
    const dBottom = maxZ - pz;
    const minPen = Math.min(dLeft, dRight, dTop, dBottom);
    if (minPen === dLeft) {
      _resolvedPos.x = minX - radius;
    } else if (minPen === dRight) {
      _resolvedPos.x = maxX + radius;
    } else if (minPen === dTop) {
      _resolvedPos.z = minZ - radius;
    } else {
      _resolvedPos.z = maxZ + radius;
    }
  }
}

function pushOutCircle(cx: number, cz: number, cr: number, radius: number) {
  const dx = _resolvedPos.x - cx;
  const dz = _resolvedPos.z - cz;
  const minDist = cr + radius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const pen = minDist - dist;
    _resolvedPos.x += (dx / dist) * pen;
    _resolvedPos.z += (dz / dist) * pen;
  } else {
    _resolvedPos.z += minDist;
  }
}

function resolveAvatarCollisions(
  pos: THREE.Vector3,
  world: CollisionWorld | undefined,
  radius: number,
  minBoundX: number,
  maxBoundX: number,
  minBoundZ: number,
  maxBoundZ: number,
) {
  _resolvedPos.x = pos.x;
  _resolvedPos.z = pos.z;

  if (world) {
    const cellSize = world.cellSize;
    for (let iter = 0; iter < 2; iter++) {
      const minCx = Math.floor((_resolvedPos.x - radius) / cellSize);
      const maxCx = Math.floor((_resolvedPos.x + radius) / cellSize);
      const minCz = Math.floor((_resolvedPos.z - radius) / cellSize);
      const maxCz = Math.floor((_resolvedPos.z + radius) / cellSize);

      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const key = hashColliderCell(cx, cz);

          const boxList = world.boxGrid.get(key);
          if (boxList) {
            for (let i = 0; i < boxList.length; i++) {
              const b = world.boxes[boxList[i]];
              pushOutBox(b.minX, b.maxX, b.minZ, b.maxZ, radius);
            }
          }

          const circleList = world.circleGrid.get(key);
          if (circleList) {
            for (let i = 0; i < circleList.length; i++) {
              const c = world.circles[circleList[i]];
              pushOutCircle(c.x, c.z, c.r, radius);
            }
          }
        }
      }

      // Live dynamic vehicles (cars, vans & bicycles)
      for (let i = 0; i < world.vehicles.length; i++) {
        const v = world.vehicles[i];
        const vx = v.mesh.position.x;
        const vz = v.mesh.position.z;
        if (Math.abs(_resolvedPos.x - vx) > 3.6 || Math.abs(_resolvedPos.z - vz) > 3.6) continue;
        const swapped = Math.abs(Math.sin(v.mesh.rotation.y)) > 0.7;
        const hx = swapped ? v.halfL : v.halfW;
        const hz = swapped ? v.halfW : v.halfL;
        pushOutBox(vx - hx, vx + hx, vz - hz, vz + hz, radius);
      }

      if (_resolvedPos.x < minBoundX) _resolvedPos.x = minBoundX;
      if (_resolvedPos.x > maxBoundX) _resolvedPos.x = maxBoundX;
      if (_resolvedPos.z < minBoundZ) _resolvedPos.z = minBoundZ;
      if (_resolvedPos.z > maxBoundZ) _resolvedPos.z = maxBoundZ;
    }
  } else {
    if (_resolvedPos.x < minBoundX) _resolvedPos.x = minBoundX;
    if (_resolvedPos.x > maxBoundX) _resolvedPos.x = maxBoundX;
    if (_resolvedPos.z < minBoundZ) _resolvedPos.z = minBoundZ;
    if (_resolvedPos.z > maxBoundZ) _resolvedPos.z = maxBoundZ;
  }

  pos.x = _resolvedPos.x;
  pos.z = _resolvedPos.z;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

export const Syria3DViewport: React.FC<Syria3DViewportProps> = ({
  sceneMode,
  activeGovId,
  activeNeighborhoodId,
  houses,
  businesses,
  timeOfDay,
  walkMode,
  leadingGovId = null,
  govHouseCounts,
  govBattleScores,
  reelsMode = false,
  reelPreset = null,
  reelTriggerSeq = 0,
  reelSeekMode = false,
  reelDurationSec = 22,
  onReelEngineReady,
  canvasRefCallback,
  interiorTarget,
  focusEntityId,
  resetCameraSignal = 0,
  zoomActionSignal = null,
  jumpSignal = 0,
  governorateSubtitles,
  onSelectGovernorate,
  onSelectHouse,
  onSelectBusiness,
  onNearbyChange,
  onMiniMapLayoutChange,
  playerPoseRef,
  walkJoystickRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [webglError, setWebglError] = useState(false);
  const [loadingScene, setLoadingScene] = useState(false);

  const propsRef = useRef({
    sceneMode,
    activeGovId,
    activeNeighborhoodId,
    houses,
    businesses,
    timeOfDay,
    walkMode,
    leadingGovId,
    govHouseCounts,
    govBattleScores,
    reelsMode,
    reelPreset,
    reelSeekMode,
    reelDurationSec,
    onReelEngineReady,
    canvasRefCallback,
    interiorTarget,
    focusEntityId,
    governorateSubtitles,
    onSelectGovernorate,
    onSelectHouse,
    onSelectBusiness,
    onNearbyChange,
    onMiniMapLayoutChange,
    playerPoseRef,
  });
  propsRef.current = {
    sceneMode,
    activeGovId,
    activeNeighborhoodId,
    houses,
    businesses,
    timeOfDay,
    walkMode,
    leadingGovId,
    govHouseCounts,
    govBattleScores,
    reelsMode,
    reelPreset,
    reelSeekMode,
    reelDurationSec,
    onReelEngineReady,
    canvasRefCallback,
    interiorTarget,
    focusEntityId,
    governorateSubtitles,
    onSelectGovernorate,
    onSelectHouse,
    onSelectBusiness,
    onNearbyChange,
    onMiniMapLayoutChange,
    playerPoseRef,
  };

  const engineRef = useRef<{
    rebuildWorld: () => void;
    updateLighting: () => void;
    flyToEntity: (entityId: string) => void;
    setWalkState: (walking: boolean) => void;
    resetCameraView: () => void;
    zoomCamera: (dir: -1 | 1) => void;
    triggerJump: () => void;
    restartReelScript: () => void;
    seekFrame: (t: number, dur?: number) => void;
    isReady: () => boolean;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      setWebglError(true);
      return;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);
    propsRef.current.canvasRefCallback?.(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const getResponsiveFov = (w: number, h: number) => {
      const ratio = w / Math.max(1, h);
      if (ratio < 0.85) return 58; // Portrait phone
      if (h < 500) return 55; // Landscape phone
      return 50;
    };

    const initW = Math.max(1, container.clientWidth);
    const initH = Math.max(1, container.clientHeight);
    const aspect = initW / initH;
    const camera = new THREE.PerspectiveCamera(
      getResponsiveFov(initW, initH),
      aspect,
      0.5,
      480,
    );
    camera.position.set(0, aspect < 0.85 ? 50 : 34, aspect < 0.85 ? 50 : 39);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 4;
    controls.maxDistance = 145;
    controls.enablePan = true;
    controls.screenSpacePanning = false;
    controls.rotateSpeed = 0.95;
    controls.zoomSpeed = 1.15;
    controls.panSpeed = 1.25;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.target.set(0, 0, 0);

    const hemiLight = new THREE.HemisphereLight(0xbadfff, 0x7a654a, 0.75);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff3db, 2.1);
    sunLight.position.set(42, 60, 36);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 210;
    const d = 85;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0xa5d8ff, 0.45);
    rimLight.position.set(-30, 18, -32);
    scene.add(rimLight);

    const humanHandle: HumanCharacterHandle = createHumanCharacter(0xd97706);
    humanHandle.root.visible = false;
    scene.add(humanHandle.root);

    let disposed = false;
    let reelClock = 0;
    let lastSeekTime = 0;
    let cinematicActive = false;
    let cinematicTime = 0;
    let mapHandle: SyriaMapHandle | null = null;
    let hoodHandle: NeighborhoodHandle | null = null;
    let interiorHandle: InteriorHandle | null = null;
    let activeRaycastTargets: THREE.Object3D[] = [];

    let flyActive = false;
    const flyCamGoal = new THREE.Vector3();
    const flyTargetGoal = new THREE.Vector3();

    const startFlyTo = (camPos: THREE.Vector3, targetPos: THREE.Vector3) => {
      flyCamGoal.copy(camPos);
      flyTargetGoal.copy(targetPos);
      flyActive = true;
    };

    const onControlsStart = () => {
      flyActive = false;
    };
    controls.addEventListener('start', onControlsStart);

    // Full 360-degree + up/down smooth camera look with inertia & multi-touch pinch zoom
    const keys: Record<string, boolean> = {};
    let targetYaw = 0;
    let smoothYaw = 0;
    let yawVelocity = 0;
    let targetPitch = DEFAULT_PITCH;
    let smoothPitch = DEFAULT_PITCH;
    let pitchVelocity = 0;
    const getDefaultWalkDist = (isInterior: boolean) => {
      const isNarrow = container.clientWidth / Math.max(1, container.clientHeight) < 0.85;
      if (isInterior) return isNarrow ? 5.8 : 5.2;
      return isNarrow ? 12.2 : 10.6;
    };

    let targetCamDist = getDefaultWalkDist(false);
    let smoothCamDist = targetCamDist;
    let velX = 0;
    let velZ = 0;
    let avatarY = 0;
    let jumpVel = 0;
    let stepAccum = 0;
    let lastNearbyId: string | null = null;
    let lastProximityCheck = 0;

    let lookPointerId: number | null = null;
    let prevLookX = 0;
    let prevLookY = 0;
    let prevPinchDist: number | null = null;
    const canvasPointers = new Map<number, { x: number; y: number }>();

    const computeFollowCameraPose = (
      charX: number,
      charZ: number,
      yaw: number,
      pitch: number,
      dist: number,
      isInterior: boolean,
    ) => {
      const pivotY = isInterior ? 1.55 : 1.75;
      const baseLookY = isInterior ? 1.55 : 1.85;
      const posPitch = Math.max(0, pitch);
      const negPitch = Math.min(0, pitch);

      let horizDist: number;
      let camY: number;
      let lookY: number;

      if (pitch >= 0) {
        horizDist = Math.cos(posPitch) * dist;
        camY = pivotY + Math.sin(posPitch) * dist;
        lookY = baseLookY;
      } else {
        horizDist = Math.cos(negPitch * 0.45) * dist;
        camY = THREE.MathUtils.clamp(pivotY + Math.sin(negPitch) * 1.15, 0.78, pivotY);
        lookY = baseLookY - Math.sin(negPitch) * 6.8;
      }

      _camGoal.set(
        charX + Math.sin(yaw) * horizDist,
        camY,
        charZ + Math.cos(yaw) * horizDist,
      );
      if (isInterior) {
        _camGoal.x = THREE.MathUtils.clamp(_camGoal.x, -8.3, 8.3);
        _camGoal.z = THREE.MathUtils.clamp(_camGoal.z, -6.2, 6.2);
        _camGoal.y = THREE.MathUtils.clamp(_camGoal.y, 0.78, 4.65);
      } else {
        _camGoal.y = Math.max(0.78, _camGoal.y);
      }

      _lookGoal.set(charX, lookY, charZ);
    };

    let lastWorldKey = '';
    let lastDataSignature = '';
    let lastFocusedKey = '';

    const placeAvatarForWalking = (x: number, z: number, yaw = 0) => {
      const isInterior = propsRef.current.sceneMode === 'interior';
      humanHandle.root.position.set(x, 0, z);
      if (isInterior) {
        resolveAvatarCollisions(
          humanHandle.root.position,
          interiorHandle?.collisions,
          AVATAR_RADIUS,
          -8.25,
          8.25,
          -6.25,
          6.25,
        );
      } else {
        const walkSpan = hoodHandle?.walkHalfSpan ?? 92;
        resolveAvatarCollisions(
          humanHandle.root.position,
          hoodHandle?.collisions,
          AVATAR_RADIUS,
          -walkSpan,
          walkSpan,
          -walkSpan,
          walkSpan,
        );
      }
      humanHandle.root.rotation.y = yaw;
      targetYaw = yaw;
      smoothYaw = yaw;
      yawVelocity = 0;
      targetPitch = DEFAULT_PITCH;
      smoothPitch = DEFAULT_PITCH;
      pitchVelocity = 0;
      targetCamDist = getDefaultWalkDist(isInterior);
      smoothCamDist = targetCamDist;
      velX = 0;
      velZ = 0;
      avatarY = 0;
      jumpVel = 0;
      humanHandle.root.position.y = 0;
      stepAccum = 0;
      computeFollowCameraPose(
        humanHandle.root.position.x,
        humanHandle.root.position.z,
        smoothYaw,
        smoothPitch,
        smoothCamDist,
        isInterior,
      );
      camera.position.copy(_camGoal);
      camera.lookAt(_lookGoal);
    };

    const clearCurrentWorld = () => {
      if (mapHandle) {
        scene.remove(mapHandle.group);
        mapHandle.dispose();
        mapHandle = null;
      }
      if (hoodHandle) {
        scene.remove(hoodHandle.group);
        hoodHandle.dispose();
        hoodHandle = null;
      }
      if (interiorHandle) {
        scene.remove(interiorHandle.group);
        interiorHandle.dispose();
        interiorHandle = null;
      }
      activeRaycastTargets = [];
      if (lastNearbyId !== null) {
        lastNearbyId = null;
        propsRef.current.onNearbyChange?.(null);
      }
    };

    const updateLighting = () => {
      const p = TIME_PALETTES[propsRef.current.timeOfDay];
      scene.background = new THREE.Color(p.sky);
      scene.fog = new THREE.FogExp2(p.fog, propsRef.current.sceneMode === 'interior' ? 0.005 : 0.0065);
      sunLight.color.setHex(p.sunColor);
      sunLight.intensity = p.sunInt;
      hemiLight.color.setHex(p.hemiSky);
      hemiLight.groundColor.setHex(p.hemiGround);
      hemiLight.intensity = p.hemiInt;
    };

    const rebuildWorld = () => {
      const {
        sceneMode: mode,
        activeGovId: govId,
        activeNeighborhoodId: hoodId,
        houses: hList,
        businesses: bList,
        timeOfDay: tod,
        interiorTarget: target,
        walkMode: walking,
        focusEntityId: focusId,
        governorateSubtitles: govSubs,
      } = propsRef.current;

      const worldKey =
        mode === 'interior'
          ? `interior:${target?.kind || ''}:${target?.id || ''}`
          : mode === 'neighborhood'
            ? `hood:${govId}:${hoodId}`
            : 'map';

      const dataSignature =
        mode === 'interior'
          ? `interior:${target?.kind || ''}:${target?.id || ''}:${tod}`
          : mode === 'neighborhood'
            ? `hood:${govId}:${hoodId}:${tod}:${hList
                .filter((x) => x.governorateId === govId && x.neighborhoodId === hoodId)
                .map((x) => `${x.id}:${x.plotIndex}:${x.instagramHandle}:${x.floors}`)
                .join('|')}:${bList
                .filter((x) => x.governorateId === govId && x.neighborhoodId === hoodId)
                .map((x) => `${x.id}:${x.plotIndex}:${x.name}`)
                .join('|')}`
            : `map:${hList.length}:${bList.length}:${propsRef.current.leadingGovId || ''}:${JSON.stringify(propsRef.current.govHouseCounts || {})}:${JSON.stringify(propsRef.current.govBattleScores || {})}:${JSON.stringify(govSubs || {})}`;

      if (dataSignature === lastDataSignature && worldKey === lastWorldKey) {
        updateLighting();
        return;
      }

      clearCurrentWorld();
      lastDataSignature = dataSignature;
      const sameWorld = worldKey === lastWorldKey;
      lastWorldKey = worldKey;
      if (!sameWorld) {
        lastFocusedKey = '';
      }

      updateLighting();

      const curAspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      const isNarrow = curAspect < 0.85;

      if (mode === 'map') {
        setLoadingScene(false);
        propsRef.current.onMiniMapLayoutChange?.(null);
        humanHandle.root.visible = false;
        mapHandle = buildSyriaMapScene(
          hList,
          bList,
          maxAnisotropy,
          govSubs || {},
          propsRef.current.leadingGovId,
          propsRef.current.govHouseCounts || {},
          propsRef.current.govBattleScores || {},
        );
        scene.add(mapHandle.group);
        activeRaycastTargets = mapHandle.raycastTargets;
        controls.enabled = true;
        controls.maxDistance = 145;
        controls.minDistance = 12;
        if (!sameWorld) {
          startFlyTo(
            new THREE.Vector3(0, isNarrow ? 50 : 34, isNarrow ? 50 : 39),
            new THREE.Vector3(0, 1.0, 1.5),
          );
        }
      } else if (mode === 'neighborhood') {
        if (!cachedNeighborhoodBuilder) {
          lastDataSignature = '';
          lastWorldKey = '';
          setLoadingScene(true);
          void loadNeighborhoodBuilder()
            .then(() => {
              if (!disposed) {
                setLoadingScene(false);
                rebuildWorld();
              }
            })
            .catch(() => {
              if (!disposed) setLoadingScene(false);
            });
          return;
        }
        setLoadingScene(false);
        hoodHandle = cachedNeighborhoodBuilder.buildNeighborhoodScene(govId, hoodId, hList, bList, tod, maxAnisotropy);
        scene.add(hoodHandle.group);
        activeRaycastTargets = hoodHandle.raycastTargets;
        const markers: MiniMapMarker[] = [];
        for (const biz of bList) {
          if (biz.governorateId === govId && biz.neighborhoodId === hoodId) {
            const tr = hoodHandle.plotTransforms.get(biz.id);
            if (tr) {
              markers.push({ id: biz.id, kind: 'business', label: biz.name, x: tr.pos.x, z: tr.pos.z });
            }
          }
        }
        for (const house of hList) {
          if (house.governorateId === govId && house.neighborhoodId === hoodId) {
            const tr = hoodHandle.plotTransforms.get(house.id);
            if (tr) {
              markers.push({
                id: house.id,
                kind: 'house',
                label: house.instagramHandle,
                x: tr.pos.x,
                z: tr.pos.z,
              });
            }
          }
        }
        propsRef.current.onMiniMapLayoutChange?.({
          halfSpan: hoodHandle.walkHalfSpan,
          markers,
        });
        controls.maxDistance = Math.max(175, hoodHandle.walkHalfSpan + 95);
        controls.minDistance = 6;
        if (walking) {
          humanHandle.root.visible = false;
          controls.enabled = false;
          flyActive = false;
          cinematicActive = !sameWorld;
          cinematicTime = 0;
          const focusTr = focusId ? hoodHandle.plotTransforms.get(focusId) : undefined;
          const targetPos = focusTr ? focusTr.pos : new THREE.Vector3(0, 1.5, 0);
          if (cinematicActive) {
            camera.position.set(targetPos.x, 82, targetPos.z + 92);
            controls.target.copy(targetPos);
            controls.update();
          } else {
            const focusKey = focusId ? `${worldKey}:${focusId}` : '';
            if (focusTr && lastFocusedKey !== focusKey) {
              lastFocusedKey = focusKey;
              const frontX = focusTr.pos.x + Math.sin(focusTr.rotY) * 7.2;
              const frontZ = focusTr.pos.z + Math.cos(focusTr.rotY) * 7.2;
              placeAvatarForWalking(frontX, frontZ, focusTr.rotY);
            } else if (!sameWorld) {
              placeAvatarForWalking(0, 19.2, 0);
            }
          }
        } else {
          humanHandle.root.visible = false;
          controls.enabled = true;
          if (!sameWorld) {
            const wideCity = hoodHandle.walkHalfSpan > 110;
            startFlyTo(
              new THREE.Vector3(
                0,
                isNarrow ? (wideCity ? 88 : 54) : wideCity ? 68 : 42,
                isNarrow ? (wideCity ? 105 : 66) : wideCity ? 90 : 54,
              ),
              new THREE.Vector3(0, 1.5, 0),
            );
          }
        }
      } else if (mode === 'interior' && target) {
        propsRef.current.onMiniMapLayoutChange?.(null);
        if (!cachedNeighborhoodBuilder) {
          lastDataSignature = '';
          lastWorldKey = '';
          setLoadingScene(true);
          void loadNeighborhoodBuilder()
            .then(() => {
              if (!disposed) {
                setLoadingScene(false);
                rebuildWorld();
              }
            })
            .catch(() => {
              if (!disposed) setLoadingScene(false);
            });
          return;
        }
        setLoadingScene(false);
        const entity =
          target.kind === 'house'
            ? {
                kind: 'house' as const,
                data: hList.find((x) => x.id === target.id) || hList[0],
              }
            : {
                kind: 'business' as const,
                data: bList.find((x) => x.id === target.id) || bList[0],
              };
        if (entity.data) {
          interiorHandle = cachedNeighborhoodBuilder.buildInteriorScene(entity, maxAnisotropy);
          scene.add(interiorHandle.group);
        }
        humanHandle.root.visible = true;
        controls.enabled = false;
        flyActive = false;
        if (!sameWorld) {
          placeAvatarForWalking(0, 4.2, 0);
        }
      }
      if (propsRef.current.reelSeekMode && engineRef.current) {
        engineRef.current.seekFrame(lastSeekTime, propsRef.current.reelDurationSec || 22);
      }
    };

    const flyToEntity = (entityId: string) => {
      if (!hoodHandle) return;
      const tr = hoodHandle.plotTransforms.get(entityId);
      if (!tr) return;
      const focusKey = `${lastWorldKey}:${entityId}`;
      lastFocusedKey = focusKey;
      const { pos, rotY } = tr;
      if (propsRef.current.walkMode) {
        const frontX = pos.x + Math.sin(rotY) * 7.2;
        const frontZ = pos.z + Math.cos(rotY) * 7.2;
        placeAvatarForWalking(frontX, frontZ, rotY);
      } else {
        const camOffset = new THREE.Vector3(
          Math.sin(rotY) * 14 + (pos.x >= 0 ? 6 : -6),
          11.5,
          Math.cos(rotY) * 14 + (pos.z >= 0 ? 5 : -5),
        );
        startFlyTo(pos.clone().add(camOffset), pos.clone().add(new THREE.Vector3(0, 2.5, 0)));
      }
    };

    const setWalkState = (walking: boolean) => {
      if (propsRef.current.sceneMode === 'neighborhood') {
        if (walking) {
          humanHandle.root.visible = true;
          controls.enabled = false;
          flyActive = false;
          placeAvatarForWalking(0, 19.2, 0);
        } else {
          humanHandle.root.visible = false;
          controls.enabled = true;
          if (lastNearbyId !== null) {
            lastNearbyId = null;
            propsRef.current.onNearbyChange?.(null);
          }
          const curAspect = container.clientWidth / Math.max(1, container.clientHeight);
          const isNarrow = curAspect < 0.85;
          startFlyTo(
            new THREE.Vector3(0, isNarrow ? 54 : 42, isNarrow ? 66 : 54),
            new THREE.Vector3(0, 1.5, 0),
          );
        }
      }
    };

    const resetCameraView = () => {
      const mode = propsRef.current.sceneMode;
      const isNarrow = container.clientWidth / Math.max(1, container.clientHeight) < 0.85;
      if (mode === 'map') {
        startFlyTo(
          new THREE.Vector3(0, isNarrow ? 50 : 34, isNarrow ? 50 : 39),
          new THREE.Vector3(0, 1.0, 1.5),
        );
      } else if (mode === 'neighborhood' && !propsRef.current.walkMode) {
        startFlyTo(
          new THREE.Vector3(0, isNarrow ? 54 : 42, isNarrow ? 66 : 54),
          new THREE.Vector3(0, 1.5, 0),
        );
      } else {
        targetYaw = humanHandle.root.rotation.y;
        targetPitch = DEFAULT_PITCH;
        pitchVelocity = 0;
        yawVelocity = 0;
        targetCamDist = getDefaultWalkDist(mode === 'interior');
      }
    };

    const zoomCamera = (dir: -1 | 1) => {
      const mode = propsRef.current.sceneMode;
      const isWalkActive = propsRef.current.walkMode || mode === 'interior';
      if (isWalkActive) {
        const isInterior = mode === 'interior';
        const minD = isInterior ? 2.6 : 4.2;
        const maxD = isInterior ? 7.8 : 22.0;
        targetCamDist = THREE.MathUtils.clamp(targetCamDist + dir * (isInterior ? 1.0 : 2.4), minD, maxD);
      } else {
        flyActive = false;
        const offset = camera.position.clone().sub(controls.target);
        const dist = offset.length();
        const factor = dir < 0 ? 0.78 : 1.28;
        const clampedDist = THREE.MathUtils.clamp(dist * factor, controls.minDistance, controls.maxDistance);
        offset.setLength(clampedDist);
        camera.position.copy(controls.target).add(offset);
      }
    };

    const triggerJump = () => {
      const isWalkActive = propsRef.current.walkMode || propsRef.current.sceneMode === 'interior';
      if (!isWalkActive) return;
      if (avatarY <= 0.01) {
        jumpVel = 7.4;
      }
    };

    const smoothstep = (edge0: number, edge1: number, x: number) => {
      const u = THREE.MathUtils.clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
      return u * u * (3 - 2 * u);
    };

    const applyReelCameraAt = (tSec: number, durSec: number) => {
      const dur = Math.max(4, durSec || propsRef.current.reelDurationSec || 22);
      const p = THREE.MathUtils.clamp(tSec / dur, 0, 1);
      const preset =
        propsRef.current.reelPreset ||
        (propsRef.current.sceneMode === 'map' ? 'battle-arena' : 'neighborhood-tour');

      // Cinema portrait lens (fov 42) per syria3d-code-reels skill
      if (Math.abs(camera.fov - 42) > 0.1) {
        camera.fov = 42;
        camera.updateProjectionMatrix();
      }

      if (preset === 'battle-arena' && propsRef.current.sceneMode === 'map') {
        const leadGovId = propsRef.current.leadingGovId || propsRef.current.activeGovId || 'damascus';
        const runnerUpId: GovernorateId = leadGovId === 'damascus' ? 'aleppo' : 'damascus';
        const leadGov = getGovernorateById(leadGovId);
        const runnerGov = getGovernorateById(runnerUpId);
        const lx = leadGov.mapPos[0] * 1.38;
        const lz = leadGov.mapPos[1] * 1.38;
        const rx = runnerGov.mapPos[0] * 1.38;
        const rz = runnerGov.mapPos[1] * 1.38;

        // Visual centroid of the 8 active Syrian governorates on the 3D map
        const cx = -6.2;
        const cz = -0.6;

        // 4 smoothstep beats with controlled 18-48° arcs (never >55° per beat)
        const b1 = smoothstep(0.0, 0.24, p);
        const b2 = smoothstep(0.24, 0.56, p);
        const b3 = smoothstep(0.56, 0.80, p);
        const b4 = smoothstep(0.80, 1.0, p);

        // Target path: 8-Gov Syria center -> #1 Leading Gov Crown -> #2 Challenger -> Wide Syria Hero
        const tx =
          THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(cx, lx, b2), rx, b3),
            cx,
            b4,
          );
        const ty =
          THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.2, 2.4, b2), 2.0, b3),
            1.2,
            b4,
          );
        const tz =
          THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(cz, lz, b2), rz, b3),
            cz,
            b4,
          );

        const radius =
          THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(40, 33, b1), 17.5, b2),
            THREE.MathUtils.lerp(20.0, 39, b4),
            b3,
          );
        const height =
          THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(31, 25, b1), 14.0, b2),
            THREE.MathUtils.lerp(15.5, 30, b4),
            b3,
          );
        // Controlled balanced orbit centered on the governorates
        const ang = 0.06 + b1 * 0.34 + b2 * 0.56 + b3 * 0.38 + b4 * 0.28;

        controls.target.set(tx, ty, tz);
        camera.position.set(tx + Math.sin(ang) * radius, height, tz + Math.cos(ang) * radius);
        camera.lookAt(controls.target);
        return;
      }

      if (preset === 'house-spotlight' && propsRef.current.sceneMode === 'neighborhood' && hoodHandle) {
        const focusId = propsRef.current.focusEntityId || propsRef.current.houses[0]?.id || '';
        const tr = focusId ? hoodHandle.plotTransforms.get(focusId) : undefined;
        const hx = tr ? tr.pos.x : 0;
        const hz = tr ? tr.pos.z : 0;
        const baseRot = tr ? tr.rotY : 0;

        const b1 = smoothstep(0.0, 0.28, p);
        const b2 = smoothstep(0.28, 0.74, p);
        const b3 = smoothstep(0.74, 1.0, p);

        const rad = THREE.MathUtils.lerp(THREE.MathUtils.lerp(30, 13.8, b1), 11.8, b2) + b3 * 14.5;
        const h = THREE.MathUtils.lerp(THREE.MathUtils.lerp(21, 6.8, b1), 5.6, b2) + b3 * 9.5;
        // Slow readable 46° front orbit around doorway nameplate
        const arcAng = baseRot - 0.36 + b1 * 0.16 + b2 * 0.78 + b3 * 0.32;

        controls.target.set(hx, THREE.MathUtils.lerp(3.2, 3.8, b3), hz);
        camera.position.set(hx + Math.sin(arcAng) * rad, h, hz + Math.cos(arcAng) * rad);
        camera.lookAt(controls.target);
        return;
      }

      if (preset === 'growth-story' && propsRef.current.sceneMode === 'neighborhood') {
        const b1 = smoothstep(0.0, 0.24, p);
        const b2 = smoothstep(0.24, 0.54, p);
        const b3 = smoothstep(0.54, 0.78, p);
        const b4 = smoothstep(0.78, 1.0, p);

        // Beat 3 = slow low roof pass along central avenue so @username signs are readable
        const passZ = THREE.MathUtils.lerp(18, -14, b3);
        const tx = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0, 2.5, b2), 0, b4);
        const tz = THREE.MathUtils.lerp(THREE.MathUtils.lerp(2, passZ, b2), 0, b4);
        const rad =
          THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(42, 30, b1), 16.5, b2),
            13.2,
            b3,
          ) + b4 * 25;
        const h =
          THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(24, 16, b1), 9.2, b2),
            7.4,
            b3,
          ) + b4 * 15.5;
        const ang = -0.25 + b1 * 0.38 + b2 * 0.56 + b3 * 0.42 + b4 * 0.36;

        controls.target.set(tx, THREE.MathUtils.lerp(3.4, 4.2, b4), tz);
        camera.position.set(tx + Math.sin(ang) * rad, h, tz + Math.cos(ang) * rad);
        camera.lookAt(controls.target);
        return;
      }

      if (propsRef.current.sceneMode === 'neighborhood') {
        // neighborhood-tour: smooth landmark -> street -> wide reveal
        const b1 = smoothstep(0.0, 0.32, p);
        const b2 = smoothstep(0.32, 0.68, p);
        const b3 = smoothstep(0.68, 1.0, p);
        const rad = THREE.MathUtils.lerp(THREE.MathUtils.lerp(36, 17, b1), 14.5, b2) + b3 * 22;
        const h = THREE.MathUtils.lerp(THREE.MathUtils.lerp(18, 8.6, b1), 7.5, b2) + b3 * 13.5;
        const ang = -0.2 + b1 * 0.55 + b2 * 0.72 + b3 * 0.48;
        controls.target.set(0, 3.8, 0);
        camera.position.set(Math.sin(ang) * rad, h, Math.cos(ang) * rad);
        camera.lookAt(controls.target);
        return;
      }

      const ang = -0.25 + p * 0.85;
      controls.target.set(0, 1.2, 1.2);
      camera.position.set(Math.sin(ang) * 42, 33, Math.cos(ang) * 42);
      camera.lookAt(controls.target);
    };

    const restartReelScript = () => {
      reelClock = 0;
      lastSeekTime = 0;
      flyActive = false;
    };

    const isReady = () => {
      const m = propsRef.current.sceneMode;
      if (m === 'map') return Boolean(mapHandle);
      if (m === 'neighborhood') return Boolean(hoodHandle);
      return Boolean(interiorHandle);
    };

    const seekFrame = (t: number, dur?: number) => {
      if (disposed) return;
      const safeT = Math.max(0, Number.isFinite(t) ? t : 0);
      const safeDur = dur && dur > 0 ? dur : propsRef.current.reelDurationSec || 22;
      const stepDelta = safeT >= lastSeekTime ? Math.min(safeT - lastSeekTime, 0.25) : 1 / 30;
      lastSeekTime = safeT;

      flyActive = false;
      cinematicActive = false;
      controls.enabled = false;
      controls.enableDamping = false;
      humanHandle.root.visible = false;

      if (mapHandle) {
        mapHandle.updateAnimation(stepDelta, safeT);
      }
      if (hoodHandle) {
        hoodHandle.updateAnimation(stepDelta, safeT);
      }
      if (interiorHandle?.updateAnimation) {
        interiorHandle.updateAnimation(stepDelta, safeT);
      }

      applyReelCameraAt(safeT, safeDur);
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      gl.flush();
    };

    engineRef.current = {
      rebuildWorld,
      updateLighting,
      flyToEntity,
      setWalkState,
      resetCameraView,
      zoomCamera,
      triggerJump,
      restartReelScript,
      seekFrame,
      isReady,
    };
    propsRef.current.onReelEngineReady?.({ seekFrame, isReady });
    rebuildWorld();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let tapCandidatePointerId: number | null = null;
    let lastHoverCheck = 0;

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const getTwoPointerDistance = () => {
      if (canvasPointers.size < 2) return null;
      const pts = Array.from(canvasPointers.values());
      return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    };

    const finishCinematicImmediately = () => {
      if (!cinematicActive || !hoodHandle) return;
      cinematicActive = false;
      const focusTr = propsRef.current.focusEntityId
        ? hoodHandle.plotTransforms.get(propsRef.current.focusEntityId)
        : undefined;
      if (propsRef.current.walkMode) {
        humanHandle.root.visible = true;
        controls.enabled = false;
        if (focusTr) {
          const frontX = focusTr.pos.x + Math.sin(focusTr.rotY) * 7.2;
          const frontZ = focusTr.pos.z + Math.cos(focusTr.rotY) * 7.2;
          placeAvatarForWalking(frontX, frontZ, focusTr.rotY);
        } else {
          placeAvatarForWalking(0, 19.2, 0);
        }
      } else {
        humanHandle.root.visible = false;
        controls.enabled = true;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      if (cinematicActive) finishCinematicImmediately();
      canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (canvasPointers.size === 1) {
        tapCandidatePointerId = e.pointerId;
        downX = e.clientX;
        downY = e.clientY;
      } else {
        tapCandidatePointerId = null;
      }

      const isWalkActive = propsRef.current.walkMode || propsRef.current.sceneMode === 'interior';
      if (isWalkActive) {
        if (canvasPointers.size === 1) {
          lookPointerId = e.pointerId;
          prevLookX = e.clientX;
          prevLookY = e.clientY;
          yawVelocity = 0;
          pitchVelocity = 0;
          prevPinchDist = null;
          if (e.pointerType !== 'touch') {
            renderer.domElement.style.cursor = 'grabbing';
          }
        } else if (canvasPointers.size === 2) {
          lookPointerId = null;
          prevPinchDist = getTwoPointerDistance();
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (canvasPointers.has(e.pointerId)) {
        canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      const isWalkActive = propsRef.current.walkMode || propsRef.current.sceneMode === 'interior';
      if (isWalkActive) {
        if (canvasPointers.size >= 2 && prevPinchDist !== null) {
          const curDist = getTwoPointerDistance();
          if (curDist !== null) {
            const deltaPinch = curDist - prevPinchDist;
            prevPinchDist = curDist;
            const minD = propsRef.current.sceneMode === 'interior' ? 2.6 : 4.2;
            const maxD = propsRef.current.sceneMode === 'interior' ? 7.8 : 22.0;
            targetCamDist = THREE.MathUtils.clamp(targetCamDist - deltaPinch * 0.028, minD, maxD);
          }
          return;
        }

        if (e.pointerId === lookPointerId) {
          const dx = e.clientX - prevLookX;
          const dy = e.clientY - prevLookY;
          prevLookX = e.clientX;
          prevLookY = e.clientY;

          const deltaYaw = -dx * 0.0056;
          const deltaPitch = dy * 0.0046;
          targetYaw += deltaYaw;
          targetPitch = THREE.MathUtils.clamp(targetPitch + deltaPitch, MIN_PITCH, MAX_PITCH);

          yawVelocity = THREE.MathUtils.clamp(deltaYaw * 24, -4.5, 4.5);
          pitchVelocity = THREE.MathUtils.clamp(deltaPitch * 18, -3.0, 3.0);
          return;
        }
      }

      if (e.pointerType === 'touch') return;
      const now = performance.now();
      if (now - lastHoverCheck < 75) return;
      lastHoverCheck = now;
      if (activeRaycastTargets.length === 0) return;

      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(activeRaycastTargets, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      canvasPointers.delete(e.pointerId);
      if (e.pointerId === lookPointerId) {
        lookPointerId = null;
        if (e.pointerType !== 'touch') {
          renderer.domElement.style.cursor = 'grab';
        }
      }
      if (canvasPointers.size < 2) {
        prevPinchDist = null;
      }
      if (canvasPointers.size === 1 && (propsRef.current.walkMode || propsRef.current.sceneMode === 'interior')) {
        const remainingEntry = Array.from(canvasPointers.entries())[0];
        if (remainingEntry) {
          lookPointerId = remainingEntry[0];
          prevLookX = remainingEntry[1].x;
          prevLookY = remainingEntry[1].y;
        }
      }

      if (e.pointerId !== tapCandidatePointerId) return;
      tapCandidatePointerId = null;

      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved > 10 || activeRaycastTargets.length === 0) return;

      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(activeRaycastTargets, false);
      if (hits.length === 0) return;

      const data = hits[0].object.userData;
      if (data.type === 'governorate') {
        soundEngine.playWhoosh();
        propsRef.current.onSelectGovernorate(data.governorateId as GovernorateId);
      } else if (data.type === 'house') {
        const found = propsRef.current.houses.find((h) => h.id === data.id);
        if (found) {
          soundEngine.playUiClick();
          propsRef.current.onSelectHouse(found);
        }
      } else if (data.type === 'business') {
        const found = propsRef.current.businesses.find((b) => b.id === data.id);
        if (found) {
          soundEngine.playUiClick();
          propsRef.current.onSelectBusiness(found);
        }
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      canvasPointers.delete(e.pointerId);
      if (e.pointerId === lookPointerId) lookPointerId = null;
      if (e.pointerId === tapCandidatePointerId) tapCandidatePointerId = null;
      if (canvasPointers.size < 2) prevPinchDist = null;
    };

    const onWheel = (e: WheelEvent) => {
      if (cinematicActive) finishCinematicImmediately();
      const isWalkActive = propsRef.current.walkMode || propsRef.current.sceneMode === 'interior';
      if (!isWalkActive) return;
      const minD = propsRef.current.sceneMode === 'interior' ? 2.6 : 4.2;
      const maxD = propsRef.current.sceneMode === 'interior' ? 7.8 : 22.0;
      targetCamDist = THREE.MathUtils.clamp(targetCamDist + e.deltaY * 0.006, minD, maxD);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      soundEngine.unlock();
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      keys[e.code] = true;
      if (
        cinematicActive &&
        (e.code === 'KeyW' ||
          e.code === 'KeyA' ||
          e.code === 'KeyS' ||
          e.code === 'KeyD' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight' ||
          e.code === 'Space')
      ) {
        finishCinematicImmediately();
      }
      if (e.code === 'Space') {
        const isWalkActive = propsRef.current.walkMode || propsRef.current.sceneMode === 'interior';
        if (isWalkActive) {
          e.preventDefault();
          triggerJump();
        }
      }
      if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        zoomCamera(-1);
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        zoomCamera(1);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };

    const canvasEl = renderer.domElement;
    canvasEl.addEventListener('pointerdown', onPointerDown);
    canvasEl.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    canvasEl.addEventListener('webglcontextlost', onContextLost);
    canvasEl.addEventListener('webglcontextrestored', onContextRestored);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 2 || h < 2) return;
      camera.aspect = w / h;
      camera.fov = getResponsiveFov(w, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(container);

    const clock = new THREE.Clock();
    let frameId = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.elapsedTime;

      if (cinematicActive && hoodHandle) {
        const hasJoystickInput =
          Math.abs(walkJoystickRef.current.forward) > 0.08 ||
          Math.abs(walkJoystickRef.current.right) > 0.08;
        if (hasJoystickInput) {
          finishCinematicImmediately();
        } else {
          cinematicTime += delta;
          const progress = Math.min(1, cinematicTime / 1.1);
          const eased = 1 - Math.pow(1 - progress, 3);
          const focusTr = propsRef.current.focusEntityId
            ? hoodHandle.plotTransforms.get(propsRef.current.focusEntityId)
            : undefined;
          const spawnX = focusTr ? focusTr.pos.x + Math.sin(focusTr.rotY) * 7.2 : 0;
          const spawnZ = focusTr ? focusTr.pos.z + Math.cos(focusTr.rotY) * 7.2 : 19.2;
          const spawnYaw = focusTr ? focusTr.rotY : 0;
          const dist = getDefaultWalkDist(false);

          computeFollowCameraPose(spawnX, spawnZ, spawnYaw, DEFAULT_PITCH, dist, false);
          const startCam = new THREE.Vector3(spawnX, 58, spawnZ + 56);
          const startLook = new THREE.Vector3(0, 1.5, 0);

          camera.position.lerpVectors(startCam, _camGoal, eased);
          _forward.lerpVectors(startLook, _lookGoal, eased);
          camera.lookAt(_forward);

          if (cinematicTime >= 1.1) {
            finishCinematicImmediately();
          }
          renderer.render(scene, camera);
          if (isSoftwareGl) afterDraw(tick);
          else frameId = requestAnimationFrame(tick);
          return;
        }
      }

      if (mapHandle) {
        mapHandle.updateAnimation(delta, elapsed);
      }
      if (hoodHandle) {
        hoodHandle.updateAnimation(delta, elapsed);
      }
      if (interiorHandle) {
        if (interiorHandle.updateAnimation) {
          interiorHandle.updateAnimation(delta, elapsed);
        } else {
          interiorHandle.animatedObjects.forEach((o) => {
            o.rotation.y += delta * 0.6;
          });
        }
      }

      const isWalking =
        propsRef.current.sceneMode === 'interior' ||
        (propsRef.current.sceneMode === 'neighborhood' && propsRef.current.walkMode);

      if (isWalking && !cinematicActive) {
        humanHandle.root.visible = true;
      }

      if (isWalking) {
        const isInteriorMode = propsRef.current.sceneMode === 'interior';
        const isKeyboardSprint = Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
        const baseSpeed = isInteriorMode ? 6.4 : 12.2;
        let fwdInput = walkJoystickRef.current.forward;
        let rightInput = walkJoystickRef.current.right;
        if (keys['KeyW'] || keys['ArrowUp']) fwdInput += 1;
        if (keys['KeyS'] || keys['ArrowDown']) fwdInput -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) rightInput += 1;
        if (keys['KeyA'] || keys['ArrowLeft']) rightInput -= 1;

        const keyMag = Math.hypot(
          (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0),
          (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0),
        );
        const joyMag = Math.hypot(walkJoystickRef.current.forward, walkJoystickRef.current.right);
        const maxAllowedMag = isKeyboardSprint ? 1.48 : Math.max(1.0, Math.min(1.28, joyMag));

        let mag = Math.hypot(fwdInput, rightInput);
        if (mag > maxAllowedMag && keyMag === 0) {
          const clampScale = maxAllowedMag / mag;
          fwdInput *= clampScale;
          rightInput *= clampScale;
          mag = maxAllowedMag;
        } else if (keyMag > 0 && mag > 0) {
          const targetMag = isKeyboardSprint ? 1.45 : 1.0;
          const clampScale = Math.min(targetMag, mag) / mag;
          fwdInput *= clampScale;
          rightInput *= clampScale;
          mag = Math.hypot(fwdInput, rightInput);
        }

        const prevX = humanHandle.root.position.x;
        const prevZ = humanHandle.root.position.z;

        // Keyboard Q / E smooth camera orbit
        if (keys['KeyQ']) targetYaw += 2.1 * delta;
        if (keys['KeyE']) targetYaw -= 2.1 * delta;

        // Apply smooth swipe look inertia when finger releases
        if (lookPointerId === null) {
          if (Math.abs(yawVelocity) > 0.005) {
            targetYaw += yawVelocity * delta;
            yawVelocity = THREE.MathUtils.damp(yawVelocity, 0, 7.5, delta);
          }
          if (Math.abs(pitchVelocity) > 0.005) {
            targetPitch = THREE.MathUtils.clamp(targetPitch + pitchVelocity * delta, MIN_PITCH, MAX_PITCH);
            pitchVelocity = THREE.MathUtils.damp(pitchVelocity, 0, 8.5, delta);
          }
        }

        smoothYaw = THREE.MathUtils.damp(smoothYaw, targetYaw, 15, delta);
        smoothPitch = THREE.MathUtils.damp(smoothPitch, targetPitch, 16, delta);
        smoothCamDist = THREE.MathUtils.damp(smoothCamDist, targetCamDist, 14, delta);

        let targetVelX = 0;
        let targetVelZ = 0;
        if (mag > 0.02) {
          const camFwdX = -Math.sin(smoothYaw);
          const camFwdZ = -Math.cos(smoothYaw);
          const camRightX = Math.cos(smoothYaw);
          const camRightZ = -Math.sin(smoothYaw);

          const rawX = camFwdX * fwdInput + camRightX * rightInput;
          const rawZ = camFwdZ * fwdInput + camRightZ * rightInput;
          const rawLen = Math.hypot(rawX, rawZ) || 1;
          const dirX = rawX / rawLen;
          const dirZ = rawZ / rawLen;

          const desiredCharYaw = Math.atan2(-dirX, -dirZ);
          const angleDiff = shortestAngleDiff(humanHandle.root.rotation.y, desiredCharYaw);
          humanHandle.root.rotation.y += angleDiff * Math.min(1, delta * 18);

          targetVelX = dirX * mag * baseSpeed;
          targetVelZ = dirZ * mag * baseSpeed;
        }

        const accelLambda = mag > 0.02 ? 16 : 13;
        velX = THREE.MathUtils.damp(velX, targetVelX, accelLambda, delta);
        velZ = THREE.MathUtils.damp(velZ, targetVelZ, accelLambda, delta);
        if (Math.abs(velX) < 0.02 && Math.abs(velZ) < 0.02 && mag <= 0.02) {
          velX = 0;
          velZ = 0;
        }

        humanHandle.root.position.x += velX * delta;
        humanHandle.root.position.z += velZ * delta;

        // Vertical jump physics
        if (avatarY > 0 || jumpVel > 0) {
          avatarY += jumpVel * delta;
          jumpVel -= 22 * delta;
          if (avatarY <= 0) {
            avatarY = 0;
            jumpVel = 0;
          }
          humanHandle.root.position.y = avatarY;
        }

        if (isInteriorMode) {
          resolveAvatarCollisions(
            humanHandle.root.position,
            interiorHandle?.collisions,
            AVATAR_RADIUS,
            -8.25,
            8.25,
            -6.25,
            6.25,
          );
        } else {
          const walkSpan = hoodHandle?.walkHalfSpan ?? 92;
          resolveAvatarCollisions(
            humanHandle.root.position,
            hoodHandle?.collisions,
            AVATAR_RADIUS,
            -walkSpan,
            walkSpan,
            -walkSpan,
            walkSpan,
          );
        }

        const movedDist = Math.hypot(
          humanHandle.root.position.x - prevX,
          humanHandle.root.position.z - prevZ,
        );
        const speedVal = Math.hypot(velX, velZ);
        const maxStep = Math.max(0.0001, baseSpeed * delta);
        const blockedRatio = speedVal > 0.25 ? movedDist / maxStep : 0;
        const effectiveSpeedRatio = Math.min(1.4, blockedRatio);

        animateHumanCharacter(humanHandle, effectiveSpeedRatio, delta, elapsed);

        // Footstep Audio Synced to Actual Unblocked Ground Stride Cadence
        if (effectiveSpeedRatio > 0.14 && avatarY <= 0.02) {
          stepAccum += delta * (0.65 + effectiveSpeedRatio * 1.35);
          if (stepAccum >= 0.44) {
            stepAccum = 0;
            const surface = isInteriorMode
              ? 'wood'
              : propsRef.current.activeGovId === 'latakia' || propsRef.current.activeGovId === 'tartus'
                ? 'sand'
                : 'stone';
            soundEngine.playFootstep(surface);
          }
        } else {
          stepAccum = 0.32;
        }

        // Proximity hint check (every 160ms in neighborhood mode)
        if (!isInteriorMode && hoodHandle && elapsed - lastProximityCheck > 0.16) {
          lastProximityCheck = elapsed;
          let closest: NearbyEntityHint | null = null;
          let bestDist = 9.2;
          for (const meta of hoodHandle.plotMeta) {
            const dSq = humanHandle.root.position.distanceTo(meta.pos);
            if (dSq < bestDist) {
              bestDist = dSq;
              closest = { id: meta.id, kind: meta.kind, label: meta.label };
            }
          }
          const nextId = closest?.id ?? null;
          if (nextId !== lastNearbyId) {
            lastNearbyId = nextId;
            propsRef.current.onNearbyChange?.(closest);
          }
        }

        // Full 360 + Up/Down Third-Person Camera Follow
        computeFollowCameraPose(
          humanHandle.root.position.x,
          humanHandle.root.position.z,
          smoothYaw,
          smoothPitch,
          smoothCamDist,
          isInteriorMode,
        );

        const followLambda = isSoftwareGl ? 20 : 16;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, followLambda, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y + avatarY * 0.5, followLambda, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, followLambda, delta);

        _lookGoal.y += avatarY * 0.65;
        camera.lookAt(_lookGoal);
      } else {
        // Keyboard WASD/Arrow Pan + Q/E Orbit in Map & Aerial Fly Modes
        const panFwd = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
        const panRight = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
        const orbitTurn = (keys['KeyQ'] ? 1 : 0) - (keys['KeyE'] ? 1 : 0);

        if (panFwd !== 0 || panRight !== 0) {
          flyActive = false;
          camera.getWorldDirection(_forward);
          _forward.y = 0;
          if (_forward.lengthSq() > 0.0001) _forward.normalize();
          const rightVec = new THREE.Vector3(-_forward.z, 0, _forward.x);
          const distScale = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.72, 14, 68);
          const step = distScale * delta * (keys['ShiftLeft'] || keys['ShiftRight'] ? 1.6 : 1);
          _moveVec
            .set(0, 0, 0)
            .addScaledVector(_forward, panFwd * step)
            .addScaledVector(rightVec, panRight * step);
          camera.position.add(_moveVec);
          controls.target.add(_moveVec);
        }
        if (orbitTurn !== 0) {
          flyActive = false;
          const offset = camera.position.clone().sub(controls.target);
          offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), orbitTurn * 1.45 * delta);
          camera.position.copy(controls.target).add(offset);
        }

        if (flyActive) {
          const dampLambda = isSoftwareGl ? 18 : 6.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, flyCamGoal.x, dampLambda, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, flyCamGoal.y, dampLambda, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, flyCamGoal.z, dampLambda, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, flyTargetGoal.x, dampLambda, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, flyTargetGoal.y, dampLambda, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, flyTargetGoal.z, dampLambda, delta);

          if (
            camera.position.distanceTo(flyCamGoal) < 0.25 &&
            controls.target.distanceTo(flyTargetGoal) < 0.2
          ) {
            flyActive = false;
          }
        }
        if (propsRef.current.reelsMode) {
          const dur = Math.max(8, propsRef.current.reelDurationSec || 22);
          reelClock = (reelClock + delta) % dur;
          applyReelCameraAt(reelClock, dur);
        } else {
          controls.update();
        }
      }

      const poseRef = propsRef.current.playerPoseRef;
      if (poseRef) {
        const isHoodWalk = propsRef.current.sceneMode === 'neighborhood' && propsRef.current.walkMode && humanHandle.root.visible;
        poseRef.current.x = isHoodWalk ? humanHandle.root.position.x : controls.target.x;
        poseRef.current.z = isHoodWalk ? humanHandle.root.position.z : controls.target.z;
        poseRef.current.yaw = smoothYaw;
        poseRef.current.walking = isHoodWalk;
      }

      renderer.render(scene, camera);

      if (!propsRef.current.reelSeekMode) {
        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      }
    }

    if (propsRef.current.reelSeekMode) {
      // Deterministic seekMode: render initial frame 0 once and wait for explicit window.seek(t) calls
      seekFrame(0, propsRef.current.reelDurationSec || 22);
    } else {
      tick();
    }

    return () => {
      disposed = true;
      propsRef.current.onReelEngineReady?.(null);
      propsRef.current.canvasRefCallback?.(null);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      canvasEl.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      clearCurrentWorld();
      humanHandle.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (canvasEl.parentNode === container) {
        container.removeChild(canvasEl);
      }
    };
  }, [walkJoystickRef]);

  useEffect(() => {
    engineRef.current?.rebuildWorld();
  }, [
    sceneMode,
    activeGovId,
    activeNeighborhoodId,
    houses,
    businesses,
    interiorTarget,
    governorateSubtitles,
    leadingGovId,
    govHouseCounts,
    govBattleScores,
  ]);

  useEffect(() => {
    if (reelsMode) {
      engineRef.current?.restartReelScript();
    }
  }, [reelsMode, reelPreset, reelTriggerSeq]);

  useEffect(() => {
    if (sceneMode === 'neighborhood') {
      engineRef.current?.rebuildWorld();
    } else {
      engineRef.current?.updateLighting();
    }
  }, [timeOfDay, sceneMode]);

  useEffect(() => {
    engineRef.current?.setWalkState(walkMode);
  }, [walkMode]);

  useEffect(() => {
    if (focusEntityId && sceneMode === 'neighborhood') {
      engineRef.current?.flyToEntity(focusEntityId);
    }
  }, [focusEntityId, sceneMode]);

  useEffect(() => {
    if (resetCameraSignal > 0) {
      engineRef.current?.resetCameraView();
    }
  }, [resetCameraSignal]);

  useEffect(() => {
    if (zoomActionSignal && zoomActionSignal.seq > 0) {
      engineRef.current?.zoomCamera(zoomActionSignal.dir);
    }
  }, [zoomActionSignal]);

  useEffect(() => {
    if (jumpSignal > 0) {
      engineRef.current?.triggerJump();
    }
  }, [jumpSignal]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b1220]">
      <div ref={mountRef} className="h-full w-full" />
      {loadingScene && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#0b1220]/70 backdrop-blur-[2px]"
        >
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/40 bg-[#0e141d]/95 px-4 py-2.5 text-xs font-bold text-amber-300 shadow-2xl sm:text-sm">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-400" />
            <span>جارٍ تحميل الحي ثلاثي الأبعاد...</span>
          </div>
        </div>
      )}
      {(contextLost || webglError) && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0e131a]/92 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-amber-500/30 bg-[#151c26] p-6">
            <h3 className="font-display text-lg font-bold text-amber-400">
              {webglError ? 'تعذّر تشغيل العرض ثلاثي الأبعاد' : 'جاري استعادة العرض ثلاثي الأبعاد'}
            </h3>
            <p className="mt-2 text-sm text-slate-300">
              {webglError
                ? 'يرجى تفعيل تسريع الرسوميات (WebGL) في المتصفح أو إعادة فتح الصفحة.'
                : 'يرجى الانتظار لحظة أو تحديث الصفحة إذا استمر التوقف.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
