import * as THREE from 'three';
import {
  CATEGORY_LABELS,
  getGovernorateById,
  getNeighborhoodById,
  type BusinessRecord,
  type GovernorateId,
  type HouseRecord,
  type TimeOfDay,
} from '../data/syriaData';
import {
  createAblaqStoneTexture,
  createBusinessBillboardTexture,
  createContactShadowTexture,
  createHouseSignTexture,
  createInteriorPhotoTexture,
  createMarbleTileTexture,
  createMenuBoardTexture,
  createPlazaTileTexture,
  createRoadTexture,
  createRugTexture,
  createStripedAwningTexture,
  createWaterTexture,
} from './proceduralTextures';

export interface NeighborhoodPlotMeta {
  id: string;
  kind: 'house' | 'business';
  label: string;
  pos: THREE.Vector3;
  rotY: number;
}

export interface WorldBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WorldCircleCollider {
  x: number;
  z: number;
  r: number;
}

export interface DynamicVehicleCollider {
  mesh: THREE.Object3D;
  halfW: number;
  halfL: number;
}

export interface CollisionWorld {
  boxes: WorldBoxCollider[];
  circles: WorldCircleCollider[];
  vehicles: DynamicVehicleCollider[];
  cellSize: number;
  boxGrid: Map<number, number[]>;
  circleGrid: Map<number, number[]>;
}

function hashCell(cx: number, cz: number): number {
  return ((cx + 512) << 12) | (cz + 512);
}

function buildCollisionWorld(
  boxes: WorldBoxCollider[],
  circles: WorldCircleCollider[],
  vehicles: DynamicVehicleCollider[] = [],
  cellSize = 24,
): CollisionWorld {
  const boxGrid = new Map<number, number[]>();
  const circleGrid = new Map<number, number[]>();

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const minCx = Math.floor(b.minX / cellSize);
    const maxCx = Math.floor(b.maxX / cellSize);
    const minCz = Math.floor(b.minZ / cellSize);
    const maxCz = Math.floor(b.maxZ / cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = hashCell(cx, cz);
        let list = boxGrid.get(key);
        if (!list) {
          list = [];
          boxGrid.set(key, list);
        }
        list.push(i);
      }
    }
  }

  for (let i = 0; i < circles.length; i++) {
    const c = circles[i];
    const minCx = Math.floor((c.x - c.r) / cellSize);
    const maxCx = Math.floor((c.x + c.r) / cellSize);
    const minCz = Math.floor((c.z - c.r) / cellSize);
    const maxCz = Math.floor((c.z + c.r) / cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = hashCell(cx, cz);
        let list = circleGrid.get(key);
        if (!list) {
          list = [];
          circleGrid.set(key, list);
        }
        list.push(i);
      }
    }
  }

  return { boxes, circles, vehicles, cellSize, boxGrid, circleGrid };
}

export interface NeighborhoodHandle {
  group: THREE.Group;
  raycastTargets: THREE.Object3D[];
  animatedObjects: THREE.Object3D[];
  nightLights: THREE.PointLight[];
  windowMaterials: THREE.MeshStandardMaterial[];
  plotPositions: Map<string, THREE.Vector3>;
  plotTransforms: Map<string, { pos: THREE.Vector3; rotY: number }>;
  plotMeta: NeighborhoodPlotMeta[];
  walkHalfSpan: number;
  collisions: CollisionWorld;
  updateAnimation: (delta: number, elapsed: number) => void;
  dispose: () => void;
}

export interface InteriorHandle {
  group: THREE.Group;
  animatedObjects: THREE.Object3D[];
  collisions: CollisionWorld;
  updateAnimation?: (delta: number, elapsed: number) => void;
  dispose: () => void;
}

interface MovingLoopActor {
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
  halfSpan: number;
  perimeter: number;
  progress: number;
  speed: number;
  direction: 1 | -1;
  halfW: number;
  halfL: number;
}

export interface UrbanPlotSlot {
  x: number;
  z: number;
  rotY: number;
  hubIndex: number;
}

export interface ClusterHubSlot {
  x: number;
  z: number;
  rotY: number;
  style: 0 | 1 | 2;
  ringDist: number;
}

const CLUSTER_HUBS_CACHE: ClusterHubSlot[] = [
  // 4 Inner Corner Community Hubs serving the first 24 prime plots
  { x: -31, z: -48, rotY: 0, style: 0, ringDist: 48 },
  { x: 31, z: -48, rotY: 0, style: 1, ringDist: 48 },
  { x: -31, z: 48, rotY: Math.PI, style: 2, ringDist: 48 },
  { x: 31, z: 48, rotY: Math.PI, style: 0, ringDist: 48 },
];

const INNER_PRIME_COORDS: { x: number; z: number; rotY: number }[] = [
  // First 24 prime plots around the Grand Civic Esplanade (±36m & ±47m)
  { x: -13, z: -36, rotY: 0 },
  { x: 13, z: -36, rotY: 0 },
  { x: -13, z: 36, rotY: Math.PI },
  { x: 13, z: 36, rotY: Math.PI },
  { x: -36, z: -13, rotY: Math.PI / 2 },
  { x: 36, z: -13, rotY: -Math.PI / 2 },
  { x: -36, z: 13, rotY: Math.PI / 2 },
  { x: 36, z: 13, rotY: -Math.PI / 2 },
  { x: -24, z: -36, rotY: 0 },
  { x: 24, z: -36, rotY: 0 },
  { x: -24, z: 36, rotY: Math.PI },
  { x: 24, z: 36, rotY: Math.PI },
  { x: -36, z: -24, rotY: Math.PI / 2 },
  { x: 36, z: -24, rotY: -Math.PI / 2 },
  { x: -36, z: 24, rotY: Math.PI / 2 },
  { x: 36, z: 24, rotY: -Math.PI / 2 },
  { x: -13, z: -47, rotY: 0 },
  { x: 13, z: -47, rotY: 0 },
  { x: -13, z: 47, rotY: Math.PI },
  { x: 13, z: 47, rotY: Math.PI },
  { x: -47, z: -13, rotY: Math.PI / 2 },
  { x: 47, z: -13, rotY: -Math.PI / 2 },
  { x: -47, z: 13, rotY: Math.PI / 2 },
  { x: 47, z: 13, rotY: -Math.PI / 2 },
];

const URBAN_SLOTS_CACHE: UrbanPlotSlot[] = INNER_PRIME_COORDS.map((p) => {
  const hubIndex = (p.x < 0 ? 0 : 1) + (p.z < 0 ? 0 : 2);
  return { ...p, hubIndex };
});

let generatedUpToRingRoad = 60;

function appendUrbanRingRow(rowDist: number, facingInward: boolean) {
  const maxSpan = rowDist - 15;
  const nsRot = facingInward ? 0 : Math.PI;
  const snRot = facingInward ? Math.PI : 0;
  const ewRot = facingInward ? Math.PI / 2 : -Math.PI / 2;
  const weRot = facingInward ? -Math.PI / 2 : Math.PI / 2;

  // March outward symmetrically from central avenue (±14m..±maxSpan)
  // Every ~3-4 houses on an arm, carve a dedicated 16m Community Hub Bay for a local mini-mall
  let cursor = 14;
  let housesInBlock = 0;

  const tempSlots: { x: number; z: number; rotY: number; arm: number; groupHint: number }[] = [];
  const rowHubIndices: number[][] = [[], [], [], [], [], [], [], []];

  while (cursor <= maxSpan) {
    if (housesInBlock >= 3 && cursor + 15.5 <= maxSpan) {
      const hubC = cursor + 2.6;
      const baseStyle = (Math.floor(rowDist / 10 + cursor / 15) % 3) as 0 | 1 | 2;
      const hubDefs: { x: number; z: number; rotY: number; arm: number }[] = [
        { x: hubC, z: -rowDist, rotY: nsRot, arm: 0 },
        { x: -hubC, z: -rowDist, rotY: nsRot, arm: 1 },
        { x: hubC, z: rowDist, rotY: snRot, arm: 2 },
        { x: -hubC, z: rowDist, rotY: snRot, arm: 3 },
        { x: -rowDist, z: hubC, rotY: ewRot, arm: 4 },
        { x: -rowDist, z: -hubC, rotY: ewRot, arm: 5 },
        { x: rowDist, z: hubC, rotY: weRot, arm: 6 },
        { x: rowDist, z: -hubC, rotY: weRot, arm: 7 },
      ];
      hubDefs.forEach((hd, hOffset) => {
        const idx = CLUSTER_HUBS_CACHE.length;
        CLUSTER_HUBS_CACHE.push({
          x: hd.x,
          z: hd.z,
          rotY: hd.rotY,
          style: ((baseStyle + hOffset) % 3) as 0 | 1 | 2,
          ringDist: rowDist,
        });
        rowHubIndices[hd.arm].push(idx);
      });
      cursor += 15.8;
      housesInBlock = 0;
      continue;
    }

    const groupHint = rowHubIndices[0].length;
    tempSlots.push(
      { x: cursor, z: -rowDist, rotY: nsRot, arm: 0, groupHint },
      { x: -cursor, z: -rowDist, rotY: nsRot, arm: 1, groupHint },
      { x: cursor, z: rowDist, rotY: snRot, arm: 2, groupHint },
      { x: -cursor, z: rowDist, rotY: snRot, arm: 3, groupHint },
      { x: -rowDist, z: cursor, rotY: ewRot, arm: 4, groupHint },
      { x: -rowDist, z: -cursor, rotY: ewRot, arm: 5, groupHint },
      { x: rowDist, z: cursor, rotY: weRot, arm: 6, groupHint },
      { x: rowDist, z: -cursor, rotY: weRot, arm: 7, groupHint },
    );
    cursor += 10.2;
    housesInBlock++;
  }

  tempSlots.forEach((slot) => {
    const armHubs = rowHubIndices[slot.arm];
    const fallbackHub = slot.arm % 4;
    const hubIndex = armHubs.length > 0 ? armHubs[Math.min(armHubs.length - 1, slot.groupHint)] : fallbackHub;
    URBAN_SLOTS_CACHE.push({
      x: slot.x,
      z: slot.z,
      rotY: slot.rotY,
      hubIndex,
    });
  });
}

// Pre-populate outer ring row (±69m) + residential rings (±90m, ±120m, ±150m, ±180m)
appendUrbanRingRow(69, true);
[90, 120, 150, 180].forEach((roadDist) => {
  appendUrbanRingRow(roadDist - 9, false);
  appendUrbanRingRow(roadDist + 9, true);
  generatedUpToRingRoad = roadDist;
});

export function getPlotTransform(plotIndex: number): UrbanPlotSlot {
  while (plotIndex >= URBAN_SLOTS_CACHE.length) {
    generatedUpToRingRoad += 30;
    appendUrbanRingRow(generatedUpToRingRoad - 9, false);
    appendUrbanRingRow(generatedUpToRingRoad + 9, true);
  }
  return URBAN_SLOTS_CACHE[plotIndex];
}

function buildHouseGroup(
  house: HouseRecord,
  ablaqTex: THREE.CanvasTexture,
  contactTex: THREE.CanvasTexture,
  windowMat: THREE.MeshStandardMaterial,
  maxAnisotropy: number,
  disposables: { dispose: () => void }[],
): THREE.Group {
  const g = new THREE.Group();

  // Unified residential architecture with user accent + optional VIP 3D upgrades
  const unifiedAccentHex = house.accentColor || '#d9a04e';
  const vipSet = new Set(house.vipUpgrades || []);
  const hasGoldenGlow = vipSet.has('goldenGlow');
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xefe3ce,
    map: ablaqTex,
    roughness: 0.85,
    metalness: 0.04,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: hasGoldenGlow ? '#fbbf24' : unifiedAccentHex,
    emissive: hasGoldenGlow ? '#b45309' : '#000000',
    emissiveIntensity: hasGoldenGlow ? 0.35 : 0,
    roughness: hasGoldenGlow ? 0.22 : 0.36,
    metalness: hasGoldenGlow ? 0.78 : 0.28,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x5c3a21,
    roughness: 0.78,
    metalness: 0.05,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x474952,
    roughness: 0.88,
    metalness: 0.08,
  });
  const domeMat = new THREE.MeshStandardMaterial({
    color: hasGoldenGlow ? 0xfbbf24 : 0xf4ead8,
    emissive: hasGoldenGlow ? 0xd97706 : 0x000000,
    emissiveIntensity: hasGoldenGlow ? 0.45 : 0,
    roughness: hasGoldenGlow ? 0.2 : 0.8,
    metalness: hasGoldenGlow ? 0.85 : 0.04,
  });
  disposables.push(wallMat, accentMat, woodMat, plinthMat, domeMat);

  const shGeom = new THREE.PlaneGeometry(8.5, 8.5);
  const shMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: 0.42 });
  const sh = new THREE.Mesh(shGeom, shMat);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  g.add(sh);
  disposables.push(shGeom, shMat);

  const plinthGeom = new THREE.BoxGeometry(6.5, 0.35, 5.9);
  const plinth = new THREE.Mesh(plinthGeom, plinthMat);
  plinth.position.y = 0.175;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  g.add(plinth);
  disposables.push(plinthGeom);

  const floors = Math.max(1, Math.min(10, Math.round(house.floors || 2)));
  const floorH = floors > 5 ? 2.15 : 2.55;
  const totalH = floors * floorH;
  const signBaseY = 0.35 + totalH + 1.3;

  const bodyGeom = new THREE.BoxGeometry(5.6, totalH, 5.0);
  const body = new THREE.Mesh(bodyGeom, wallMat);
  body.position.y = 0.35 + totalH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const roofCapGeom = new THREE.BoxGeometry(5.9, 0.32, 5.3);
  const roofCap = new THREE.Mesh(roofCapGeom, accentMat);
  roofCap.position.y = 0.35 + totalH + 0.16;
  const domeGeom = new THREE.SphereGeometry(1.12, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const dome = new THREE.Mesh(domeGeom, domeMat);
  dome.position.y = 0.35 + totalH + 0.3;
  g.add(roofCap, dome);
  disposables.push(bodyGeom, roofCapGeom, domeGeom);

  const doorFrameGeom = new THREE.BoxGeometry(1.5, 2.0, 0.25);
  const doorFrame = new THREE.Mesh(doorFrameGeom, accentMat);
  doorFrame.position.set(0, 1.35, 2.52);
  const doorGeom = new THREE.BoxGeometry(1.1, 1.8, 0.3);
  const door = new THREE.Mesh(doorGeom, woodMat);
  door.position.set(0, 1.25, 2.54);
  g.add(doorFrame, door);
  disposables.push(doorFrameGeom, doorGeom);

  const winGeom = new THREE.BoxGeometry(0.9, 1.05, 0.15);
  const balGeom = new THREE.BoxGeometry(2.2, 0.18, 0.85);
  disposables.push(winGeom, balGeom);

  for (let f = 0; f < floors; f++) {
    const wy = 0.35 + f * floorH + floorH * 0.54;
    [-1.65, 1.65].forEach((wx) => {
      const w = new THREE.Mesh(winGeom, windowMat);
      w.position.set(wx, wy, 2.52);
      g.add(w);
    });
  }

  if (floors >= 2) {
    const bal = new THREE.Mesh(balGeom, accentMat);
    bal.position.set(0, 0.35 + floorH + 0.1, 2.9);
    g.add(bal);
  }

  // VIP Upgrade: Courtyard Pool & Fountain
  if (vipSet.has('pool')) {
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.7 });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.25,
    });
    const rimGeom = new THREE.BoxGeometry(2.2, 0.22, 1.5);
    const poolWaterGeom = new THREE.PlaneGeometry(1.9, 1.2);
    const rim = new THREE.Mesh(rimGeom, rimMat);
    rim.position.set(-2.1, 0.44, 3.65);
    const pWater = new THREE.Mesh(poolWaterGeom, waterMat);
    pWater.rotation.x = -Math.PI / 2;
    pWater.position.set(-2.1, 0.56, 3.65);
    g.add(rim, pWater);
    disposables.push(rimMat, waterMat, rimGeom, poolWaterGeom);
  }

  // VIP Upgrade: Parked Luxury Car in Front
  if (vipSet.has('vipCar')) {
    const carBodyMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.7 });
    const carGlassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.5 });
    const carBaseGeom = new THREE.BoxGeometry(1.25, 0.42, 2.2);
    const carCabinGeom = new THREE.BoxGeometry(1.05, 0.34, 1.15);
    const carBase = new THREE.Mesh(carBaseGeom, carBodyMat);
    carBase.position.set(2.35, 0.56, 3.85);
    carBase.castShadow = true;
    const carCabin = new THREE.Mesh(carCabinGeom, carGlassMat);
    carCabin.position.set(2.35, 0.9, 3.78);
    g.add(carBase, carCabin);
    disposables.push(carBodyMat, carGlassMat, carBaseGeom, carCabinGeom);
  }

  // VIP Upgrade: Syrian Jasmine & Cypress Garden Planters
  if (vipSet.has('garden')) {
    const potMat = new THREE.MeshStandardMaterial({ color: 0x9a5b32, roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
    const potGeom = new THREE.CylinderGeometry(0.32, 0.24, 0.42, 8);
    const bushGeom = new THREE.ConeGeometry(0.45, 1.25, 8);
    [-1.15, 1.15].forEach((px) => {
      const pot = new THREE.Mesh(potGeom, potMat);
      pot.position.set(px, 0.56, 3.25);
      const bush = new THREE.Mesh(bushGeom, leafMat);
      bush.position.set(px, 1.28, 3.25);
      bush.castShadow = true;
      g.add(pot, bush);
    });
    disposables.push(potMat, leafMat, potGeom, bushGeom);
  }

  const signTex = createHouseSignTexture(
    house.instagramHandle,
    hasGoldenGlow ? `⭐ بيت VIP · ${floors} طوابق` : 'اضغط للدخول والاستكشاف',
    hasGoldenGlow ? '#fbbf24' : unifiedAccentHex,
    maxAnisotropy,
  );
  const signGeom = new THREE.PlaneGeometry(4.4, 1.35);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide });
  const sign = new THREE.Mesh(signGeom, signMat);
  sign.position.set(0, signBaseY, 2.45);
  g.add(sign);
  disposables.push(signTex, signGeom, signMat);

  const roofSignTex = createHouseSignTexture(
    house.instagramHandle,
    'سقف المنزل',
    unifiedAccentHex,
    maxAnisotropy,
  );
  const roofSignGeom = new THREE.PlaneGeometry(3.8, 1.2);
  const roofSignMat = new THREE.MeshBasicMaterial({ map: roofSignTex, side: THREE.DoubleSide });
  const roofSign = new THREE.Mesh(roofSignGeom, roofSignMat);
  roofSign.rotation.x = -Math.PI / 3.2;
  roofSign.position.set(0, 0.35 + totalH + 1.05, 0);
  g.add(roofSign);
  disposables.push(roofSignTex, roofSignGeom, roofSignMat);

  const proxyGeom = new THREE.BoxGeometry(6.6, totalH + 2.5, 6.2);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxy = new THREE.Mesh(proxyGeom, proxyMat);
  proxy.position.y = (totalH + 2.5) / 2;
  proxy.layers.set(1);
  proxy.userData = { type: 'house', id: house.id };
  g.add(proxy);
  disposables.push(proxyGeom, proxyMat);

  return g;
}

/**
 * Unified GPU InstancedMesh Batch Renderer:
 * Renders all remaining follower houses with one cohesive Syrian residential design in ~9 draw calls total.
 */
function buildInstancedHousesBatch(
  entries: { house: HouseRecord; x: number; z: number; rotY: number }[],
  ablaqTex: THREE.CanvasTexture,
  contactTex: THREE.CanvasTexture,
  windowMat: THREE.MeshStandardMaterial,
  group: THREE.Group,
  raycastTargets: THREE.Object3D[],
  disposables: { dispose: () => void }[],
) {
  const count = entries.length;
  if (count === 0) return;

  const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const ablaqWallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xefe3ce, map: ablaqTex, roughness: 0.85, metalness: 0.04 }));
  const accentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9a04e, roughness: 0.36, metalness: 0.28 }));
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.78, metalness: 0.05 }));
  const plinthMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x474952, roughness: 0.88, metalness: 0.08 }));
  const domeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4ead8, roughness: 0.8, metalness: 0.04 }));
  const shMat = trackMat(new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: 0.42 }));

  const floors = 2;
  const floorH = 2.65;
  const totalH = floors * floorH;

  const shGeom = trackGeom(new THREE.PlaneGeometry(8.5, 8.5));
  const plinthGeom = trackGeom(new THREE.BoxGeometry(6.5, 0.35, 5.9));
  const bodyGeom = trackGeom(new THREE.BoxGeometry(5.6, totalH, 5.0));
  const roofGeom = trackGeom(new THREE.BoxGeometry(5.9, 0.32, 5.3));
  const domeGeom = trackGeom(new THREE.SphereGeometry(1.12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2));
  const balGeom = trackGeom(new THREE.BoxGeometry(2.2, 0.18, 0.85));
  const frameGeom = trackGeom(new THREE.BoxGeometry(1.5, 2.0, 0.25));
  const doorGeom = trackGeom(new THREE.BoxGeometry(1.1, 1.8, 0.3));
  const winGeom = trackGeom(new THREE.BoxGeometry(0.9, 1.05, 0.15));
  const sharedProxyGeom = trackGeom(new THREE.BoxGeometry(6.6, totalH + 2.5, 6.2));
  const sharedProxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));

  const shInst = new THREE.InstancedMesh(shGeom, shMat, count);
  const plinthInst = new THREE.InstancedMesh(plinthGeom, plinthMat, count);
  const bodyInst = new THREE.InstancedMesh(bodyGeom, ablaqWallMat, count);
  const roofInst = new THREE.InstancedMesh(roofGeom, accentMat, count);
  const domeInst = new THREE.InstancedMesh(domeGeom, domeMat, count);
  const balInst = new THREE.InstancedMesh(balGeom, accentMat, count);
  const frameInst = new THREE.InstancedMesh(frameGeom, accentMat, count);
  const doorInst = new THREE.InstancedMesh(doorGeom, woodMat, count);
  const winInst = new THREE.InstancedMesh(winGeom, windowMat, count * floors * 2);

  plinthInst.receiveShadow = true;
  bodyInst.castShadow = true;
  bodyInst.receiveShadow = true;

  const parentObj = new THREE.Object3D();
  const localObj = new THREE.Object3D();
  const worldMat = new THREE.Matrix4();

  let winIdx = 0;
  entries.forEach(({ house, x, z, rotY }, idx) => {
    parentObj.position.set(x, 0, z);
    parentObj.rotation.set(0, rotY, 0);
    parentObj.scale.set(1, 1, 1);
    parentObj.updateMatrix();

    localObj.scale.set(1, 1, 1);

    localObj.position.set(0, 0.02, 0);
    localObj.rotation.set(-Math.PI / 2, 0, 0);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    shInst.setMatrixAt(idx, worldMat);

    localObj.rotation.set(0, 0, 0);
    localObj.position.set(0, 0.175, 0);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    plinthInst.setMatrixAt(idx, worldMat);

    localObj.position.set(0, 0.35 + totalH / 2, 0);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    bodyInst.setMatrixAt(idx, worldMat);

    localObj.position.set(0, 0.35 + totalH + 0.16, 0);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    roofInst.setMatrixAt(idx, worldMat);

    localObj.position.set(0, 0.35 + totalH + 0.3, 0);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    domeInst.setMatrixAt(idx, worldMat);

    localObj.position.set(0, 0.35 + floorH + 0.1, 2.9);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    balInst.setMatrixAt(idx, worldMat);

    localObj.position.set(0, 1.35, 2.52);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    frameInst.setMatrixAt(idx, worldMat);

    localObj.position.set(0, 1.25, 2.54);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    doorInst.setMatrixAt(idx, worldMat);

    for (let f = 0; f < floors; f++) {
      const wy = 0.35 + f * floorH + 1.45;
      [-1.65, 1.65].forEach((wx) => {
        localObj.position.set(wx, wy, 2.52);
        localObj.updateMatrix();
        worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
        winInst.setMatrixAt(winIdx++, worldMat);
      });
    }

    const proxy = new THREE.Mesh(sharedProxyGeom, sharedProxyMat);
    proxy.position.set(x, (totalH + 2.5) / 2, z);
    proxy.rotation.y = rotY;
    proxy.layers.set(1);
    proxy.userData = { type: 'house', id: house.id };
    group.add(proxy);
    raycastTargets.push(proxy);
  });

  [shInst, plinthInst, bodyInst, roofInst, domeInst, balInst, frameInst, doorInst, winInst].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    group.add(m);
  });
}

/**
 * Varied Neighborhood Mini-Mall & Community Hub Complexes (3 distinct architectural models via GPU InstancedMesh).
 * Placed automatically around residential house clusters so residents have malls & plazas steps away from home.
 */
function buildInstancedClusterHubsBatch(
  hubs: ClusterHubSlot[],
  ablaqTex: THREE.CanvasTexture,
  contactTex: THREE.CanvasTexture,
  windowMat: THREE.MeshStandardMaterial,
  group: THREE.Group,
  disposables: { dispose: () => void }[],
) {
  const count = hubs.length;
  if (count === 0) return;

  const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const deckMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.78, metalness: 0.06 }));
  const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xefe3ce, map: ablaqTex, roughness: 0.8 }));
  const modernBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55, metalness: 0.1 }));
  const glassFacadeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.14, metalness: 0.4, emissive: 0x0c4a6e, emissiveIntensity: 0.45 }),
  );
  const accentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.45 }));
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.78 }));
  const greenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b7a3e, roughness: 0.86 }));
  const shMat = trackMat(new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: 0.45 }));

  const unitBoxGeom = trackGeom(new THREE.BoxGeometry(1, 1, 1));
  const shGeom = trackGeom(new THREE.PlaneGeometry(14.5, 9.5));
  const pillarGeom = trackGeom(new THREE.CylinderGeometry(0.18, 0.22, 3.2, 8));
  const domeGeom = trackGeom(new THREE.SphereGeometry(1.35, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2));
  const umbGeom = trackGeom(new THREE.ConeGeometry(1.25, 0.55, 8));
  const treeCrownGeom = trackGeom(new THREE.IcosahedronGeometry(0.95, 1));

  const shInst = new THREE.InstancedMesh(shGeom, shMat, count);
  const deckInst = new THREE.InstancedMesh(unitBoxGeom, deckMat, count);
  const treesInst = new THREE.InstancedMesh(treeCrownGeom, greenMat, count * 2);
  deckInst.receiveShadow = true;

  const parentObj = new THREE.Object3D();
  const localObj = new THREE.Object3D();
  const worldMat = new THREE.Matrix4();
  const c = new THREE.Color();

  hubs.forEach((hub, i) => {
    parentObj.position.set(hub.x, 0, hub.z);
    parentObj.rotation.set(0, hub.rotY, 0);
    parentObj.updateMatrix();

    localObj.position.set(0, 0.025, 0);
    localObj.rotation.set(-Math.PI / 2, 0, 0);
    localObj.scale.set(1, 1, 1);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    shInst.setMatrixAt(i, worldMat);

    localObj.position.set(0, 0.14, 0);
    localObj.rotation.set(0, 0, 0);
    localObj.scale.set(12.2, 0.28, 7.6);
    localObj.updateMatrix();
    worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
    deckInst.setMatrixAt(i, worldMat);

    [-5.3, 5.3].forEach((tx, ti) => {
      localObj.position.set(tx, 1.15, 2.75);
      localObj.scale.set(1, 1.2, 1);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      treesInst.setMatrixAt(i * 2 + ti, worldMat);
    });
  });

  const finalize = (m: THREE.InstancedMesh) => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    group.add(m);
  };
  [shInst, deckInst, treesInst].forEach(finalize);

  const style0 = hubs.filter((h) => h.style === 0);
  const style1 = hubs.filter((h) => h.style === 1);
  const style2 = hubs.filter((h) => h.style === 2);

  // Model 0: Modern Two-Story Glass Mini-Mall (مول زجاجي عصري)
  if (style0.length > 0) {
    const n = style0.length;
    const mainBlock = new THREE.InstancedMesh(unitBoxGeom, modernBodyMat, n);
    const wingBlock = new THREE.InstancedMesh(unitBoxGeom, modernBodyMat, n);
    const vitrine = new THREE.InstancedMesh(unitBoxGeom, glassFacadeMat, n);
    const fascia = new THREE.InstancedMesh(unitBoxGeom, accentMat, n);
    mainBlock.castShadow = true;
    wingBlock.castShadow = true;

    style0.forEach((hub, i) => {
      parentObj.position.set(hub.x, 0, hub.z);
      parentObj.rotation.set(0, hub.rotY, 0);
      parentObj.updateMatrix();

      localObj.rotation.set(0, 0, 0);
      localObj.position.set(-1.6, 3.0, -0.8);
      localObj.scale.set(6.8, 5.5, 4.4);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      mainBlock.setMatrixAt(i, worldMat);

      localObj.position.set(3.4, 2.0, -0.4);
      localObj.scale.set(3.8, 3.5, 4.2);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      wingBlock.setMatrixAt(i, worldMat);

      localObj.position.set(-0.2, 2.1, 1.55);
      localObj.scale.set(9.2, 3.1, 0.22);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      vitrine.setMatrixAt(i, worldMat);

      localObj.position.set(-0.2, 5.95, -0.5);
      localObj.scale.set(10.6, 0.5, 4.8);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      fascia.setMatrixAt(i, worldMat);
      c.setHex(i % 2 === 0 ? 0x0284c7 : 0xd97706);
      fascia.setColorAt(i, c);
    });
    [mainBlock, wingBlock, vitrine, fascia].forEach(finalize);
  }

  // Model 1: Traditional Stone Arcade Souq Plaza (مجمع سوق حجر أبلق بأقواس)
  if (style1.length > 0) {
    const n = style1.length;
    const hall = new THREE.InstancedMesh(unitBoxGeom, stoneMat, n);
    const canopy = new THREE.InstancedMesh(unitBoxGeom, accentMat, n);
    const dome = new THREE.InstancedMesh(domeGeom, stoneMat, n);
    const wins = new THREE.InstancedMesh(unitBoxGeom, windowMat, n * 3);
    const pillars = new THREE.InstancedMesh(pillarGeom, stoneMat, n * 4);
    hall.castShadow = true;

    style1.forEach((hub, i) => {
      parentObj.position.set(hub.x, 0, hub.z);
      parentObj.rotation.set(0, hub.rotY, 0);
      parentObj.updateMatrix();

      localObj.rotation.set(0, 0, 0);
      localObj.position.set(0, 2.4, -0.9);
      localObj.scale.set(10.2, 4.3, 4.2);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      hall.setMatrixAt(i, worldMat);

      localObj.position.set(0, 3.25, 1.9);
      localObj.rotation.set(0.18, 0, 0);
      localObj.scale.set(10.4, 0.24, 1.9);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      canopy.setMatrixAt(i, worldMat);
      c.setHex(i % 2 === 0 ? 0xb45309 : 0x0f766e);
      canopy.setColorAt(i, c);

      localObj.rotation.set(0, 0, 0);
      localObj.position.set(0, 4.55, -0.9);
      localObj.scale.set(1, 1, 1);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      dome.setMatrixAt(i, worldMat);

      [-3.1, 0, 3.1].forEach((wx, wi) => {
        localObj.position.set(wx, 1.9, 1.24);
        localObj.scale.set(1.9, 1.9, 0.18);
        localObj.updateMatrix();
        worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
        wins.setMatrixAt(i * 3 + wi, worldMat);
      });

      [-4.4, -1.5, 1.5, 4.4].forEach((px, pi) => {
        localObj.position.set(px, 1.75, 2.55);
        localObj.scale.set(1, 1, 1);
        localObj.updateMatrix();
        worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
        pillars.setMatrixAt(i * 4 + pi, worldMat);
      });
    });
    [hall, canopy, dome, wins, pillars].forEach(finalize);
  }

  // Model 2: Lifestyle Cafe & Market Terrace Hub (مجمع كافيه ومطعم ومتجر حيوي)
  if (style2.length > 0) {
    const n = style2.length;
    const market = new THREE.InstancedMesh(unitBoxGeom, modernBodyMat, n);
    const awning = new THREE.InstancedMesh(unitBoxGeom, accentMat, n);
    const pergola = new THREE.InstancedMesh(unitBoxGeom, woodMat, n);
    const parasols = new THREE.InstancedMesh(umbGeom, accentMat, n * 2);
    const shopWins = new THREE.InstancedMesh(unitBoxGeom, windowMat, n * 2);
    market.castShadow = true;

    style2.forEach((hub, i) => {
      parentObj.position.set(hub.x, 0, hub.z);
      parentObj.rotation.set(0, hub.rotY, 0);
      parentObj.updateMatrix();

      localObj.rotation.set(0, 0, 0);
      localObj.position.set(0, 2.5, -1.0);
      localObj.scale.set(9.8, 4.5, 4.0);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      market.setMatrixAt(i, worldMat);

      localObj.position.set(0, 4.92, -0.9);
      localObj.scale.set(10.5, 0.42, 4.6);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      awning.setMatrixAt(i, worldMat);
      c.setHex(i % 2 === 0 ? 0xe11d48 : 0x059669);
      awning.setColorAt(i, c);

      localObj.position.set(0, 2.95, 1.9);
      localObj.scale.set(9.4, 0.16, 2.0);
      localObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
      pergola.setMatrixAt(i, worldMat);

      [-2.3, 2.3].forEach((ux, ui) => {
        localObj.position.set(ux, 2.35, 2.3);
        localObj.scale.set(1, 1, 1);
        localObj.updateMatrix();
        worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
        parasols.setMatrixAt(i * 2 + ui, worldMat);
        c.setHex(ui === 0 ? 0xf59e0b : 0x0284c7);
        parasols.setColorAt(i * 2 + ui, c);

        localObj.position.set(ux, 1.9, 1.05);
        localObj.scale.set(3.2, 2.2, 0.18);
        localObj.updateMatrix();
        worldMat.multiplyMatrices(parentObj.matrix, localObj.matrix);
        shopWins.setMatrixAt(i * 2 + ui, worldMat);
      });
    });
    [market, awning, pergola, parasols, shopWins].forEach(finalize);
  }
}

interface ShopWaypoint {
  x: number;
  z: number;
  pause: number;
  faceYaw?: number;
}

interface ShopPersonActor {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  mode: 'idle' | 'walker';
  phase: number;
  walkPhase: number;
  baseY: number;
  speed: number;
  waypoints?: ShopWaypoint[];
  waypointIdx: number;
  segT: number;
  pauseTimer: number;
  isExteriorStep?: boolean;
}

interface ShopPersonAssets {
  legGeom: THREE.BoxGeometry;
  shoeGeom: THREE.BoxGeometry;
  torsoGeom: THREE.BoxGeometry;
  headGeom: THREE.BoxGeometry;
  hairGeom: THREE.BoxGeometry;
  armGeom: THREE.BoxGeometry;
  eyeGeom: THREE.BoxGeometry;
  bagGeom: THREE.BoxGeometry;
  shadowGeom: THREE.PlaneGeometry;
  skinMats: THREE.MeshStandardMaterial[];
  hairMats: THREE.MeshStandardMaterial[];
  shirtMats: THREE.MeshStandardMaterial[];
  staffShirtMat: THREE.MeshStandardMaterial;
  pantsMats: THREE.MeshStandardMaterial[];
  shoeMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  bagMats: THREE.MeshStandardMaterial[];
  shadowMat: THREE.MeshBasicMaterial;
}

function createShopPersonAssets(
  contactTex: THREE.CanvasTexture,
  disposables: { dispose: () => void }[],
): ShopPersonAssets {
  const legGeom = new THREE.BoxGeometry(0.14, 0.44, 0.16);
  const shoeGeom = new THREE.BoxGeometry(0.16, 0.1, 0.22);
  const torsoGeom = new THREE.BoxGeometry(0.42, 0.48, 0.24);
  const headGeom = new THREE.BoxGeometry(0.32, 0.32, 0.32);
  const hairGeom = new THREE.BoxGeometry(0.34, 0.14, 0.34);
  const armGeom = new THREE.BoxGeometry(0.12, 0.42, 0.14);
  const eyeGeom = new THREE.BoxGeometry(0.04, 0.04, 0.02);
  const bagGeom = new THREE.BoxGeometry(0.18, 0.22, 0.1);
  const shadowGeom = new THREE.PlaneGeometry(0.95, 0.95);

  const skinMats = [0xebc49c, 0xd8a87e, 0xf2d1b3].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.02 }),
  );
  const hairMats = [0x241811, 0x4a2f1d, 0x18181b].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.05 }),
  );
  const shirtMats = [0x0ea5e9, 0xef4444, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xf43f5e, 0xf8fafc].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.06 }),
  );
  const staffShirtMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.08 });
  const pantsMats = [0x1e293b, 0x334155, 0x475569].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.04 }),
  );
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.1 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
  const bagMats = [0xf59e0b, 0xec4899].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1 }),
  );
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.4,
  });

  disposables.push(
    legGeom,
    shoeGeom,
    torsoGeom,
    headGeom,
    hairGeom,
    armGeom,
    eyeGeom,
    bagGeom,
    shadowGeom,
    ...skinMats,
    ...hairMats,
    ...shirtMats,
    staffShirtMat,
    ...pantsMats,
    shoeMat,
    eyeMat,
    ...bagMats,
    shadowMat,
  );

  return {
    legGeom,
    shoeGeom,
    torsoGeom,
    headGeom,
    hairGeom,
    armGeom,
    eyeGeom,
    bagGeom,
    shadowGeom,
    skinMats,
    hairMats,
    shirtMats,
    staffShirtMat,
    pantsMats,
    shoeMat,
    eyeMat,
    bagMats,
    shadowMat,
  };
}

function createShopPersonMesh(
  assets: ShopPersonAssets,
  variantIdx: number,
  options: { isStaff?: boolean; hasBag?: boolean; scale?: number } = {},
): Omit<ShopPersonActor, 'mode' | 'phase' | 'walkPhase' | 'baseY' | 'speed' | 'waypointIdx' | 'segT' | 'pauseTimer'> {
  const root = new THREE.Group();
  const scale = options.scale ?? 1.0;
  root.scale.setScalar(scale);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const shadow = new THREE.Mesh(assets.shadowGeom, assets.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  const skinMat = assets.skinMats[variantIdx % assets.skinMats.length];
  const hairMat = assets.hairMats[(variantIdx + 1) % assets.hairMats.length];
  const shirtMat = options.isStaff
    ? assets.staffShirtMat
    : assets.shirtMats[variantIdx % assets.shirtMats.length];
  const pantsMat = assets.pantsMats[variantIdx % assets.pantsMats.length];

  const makeLeg = (xOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 0.52, 0);
    const leg = new THREE.Mesh(assets.legGeom, pantsMat);
    leg.position.y = -0.22;
    const shoe = new THREE.Mesh(assets.shoeGeom, assets.shoeMat);
    shoe.position.set(0, -0.47, 0.04);
    pivot.add(leg, shoe);
    bodyGroup.add(pivot);
    return pivot;
  };

  const leftLegPivot = makeLeg(-0.11);
  const rightLegPivot = makeLeg(0.11);

  const torso = new THREE.Mesh(assets.torsoGeom, shirtMat);
  torso.position.y = 0.82;
  bodyGroup.add(torso);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.08, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(assets.headGeom, skinMat);
  head.position.y = 0.16;
  headGroup.add(head);

  [-0.07, 0.07].forEach((ex) => {
    const eye = new THREE.Mesh(assets.eyeGeom, assets.eyeMat);
    eye.position.set(ex, 0.18, 0.165);
    headGroup.add(eye);
  });

  const hair = new THREE.Mesh(assets.hairGeom, hairMat);
  hair.position.set(0, 0.35, 0);
  headGroup.add(hair);

  const makeArm = (xOffset: number, attachBag: boolean) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 1.0, 0);
    const arm = new THREE.Mesh(assets.armGeom, shirtMat);
    arm.position.y = -0.21;
    pivot.add(arm);
    if (attachBag) {
      const bag = new THREE.Mesh(assets.bagGeom, assets.bagMats[variantIdx % assets.bagMats.length]);
      bag.position.set(0, -0.48, 0.04);
      pivot.add(bag);
    }
    bodyGroup.add(pivot);
    return pivot;
  };

  const leftArmPivot = makeArm(-0.28, false);
  const rightArmPivot = makeArm(0.28, Boolean(options.hasBag));

  return {
    root,
    bodyGroup,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
  };
}

function shortestYawDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function computeDeckStepElevation(z: number): number {
  if (z <= 3.95) return 0.35;
  if (z >= 4.55) return 0.05;
  const t = (z - 3.95) / 0.6;
  return 0.35 - t * 0.3;
}

function updateShopPeople(people: ShopPersonActor[], delta: number, elapsed: number): void {
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (p.mode === 'idle' || !p.waypoints || p.waypoints.length < 2) {
      p.bodyGroup.position.y = Math.sin(elapsed * 2.1 + p.phase) * 0.012;
      p.headGroup.rotation.y = Math.sin(elapsed * 1.05 + p.phase) * 0.28;
      p.rightArmPivot.rotation.x = -0.18 + Math.sin(elapsed * 2.2 + p.phase) * 0.14;
      p.leftArmPivot.rotation.x = Math.sin(elapsed * 1.6 + p.phase) * 0.08;
      continue;
    }

    if (p.pauseTimer > 0) {
      p.pauseTimer -= delta;
      p.leftLegPivot.rotation.x = THREE.MathUtils.damp(p.leftLegPivot.rotation.x, 0, 12, delta);
      p.rightLegPivot.rotation.x = THREE.MathUtils.damp(p.rightLegPivot.rotation.x, 0, 12, delta);
      p.leftArmPivot.rotation.x = THREE.MathUtils.damp(p.leftArmPivot.rotation.x, 0, 12, delta);
      p.rightArmPivot.rotation.x = THREE.MathUtils.damp(
        p.rightArmPivot.rotation.x,
        -0.12 + Math.sin(elapsed * 2.4 + p.phase) * 0.1,
        10,
        delta,
      );
      p.bodyGroup.position.y = THREE.MathUtils.damp(
        p.bodyGroup.position.y,
        Math.sin(elapsed * 2.2 + p.phase) * 0.01,
        10,
        delta,
      );
      p.headGroup.rotation.y = Math.sin(elapsed * 1.4 + p.phase) * 0.26;
      const wp = p.waypoints[p.waypointIdx];
      if (wp.faceYaw !== undefined) {
        p.root.rotation.y += shortestYawDiff(p.root.rotation.y, wp.faceYaw) * Math.min(1, delta * 8);
      }
      continue;
    }

    const curr = p.waypoints[p.waypointIdx];
    const nextIdx = (p.waypointIdx + 1) % p.waypoints.length;
    const next = p.waypoints[nextIdx];
    const dx = next.x - curr.x;
    const dz = next.z - curr.z;
    const segLen = Math.hypot(dx, dz);

    p.segT += (p.speed * delta) / Math.max(0.08, segLen);
    if (p.segT >= 1) {
      p.waypointIdx = nextIdx;
      p.segT = 0;
      p.pauseTimer = next.pause;
    }

    const activeCurr = p.waypoints[p.waypointIdx];
    const activeNext = p.waypoints[(p.waypointIdx + 1) % p.waypoints.length];
    const x = THREE.MathUtils.lerp(activeCurr.x, activeNext.x, p.segT);
    const z = THREE.MathUtils.lerp(activeCurr.z, activeNext.z, p.segT);
    const y = p.isExteriorStep ? computeDeckStepElevation(z) : p.baseY;
    p.root.position.set(x, y, z);

    const moveDx = activeNext.x - activeCurr.x;
    const moveDz = activeNext.z - activeCurr.z;
    if (Math.hypot(moveDx, moveDz) > 0.01) {
      const desiredYaw = Math.atan2(moveDx, moveDz);
      p.root.rotation.y += shortestYawDiff(p.root.rotation.y, desiredYaw) * Math.min(1, delta * 12);
    }

    p.walkPhase += delta * (6.2 + p.speed * 2.4);
    const swing = Math.sin(p.walkPhase) * 0.68;
    p.leftLegPivot.rotation.x = swing;
    p.rightLegPivot.rotation.x = -swing;
    p.leftArmPivot.rotation.x = -swing * 0.78;
    p.rightArmPivot.rotation.x = swing * 0.78;
    p.bodyGroup.position.y = Math.abs(Math.sin(p.walkPhase)) * 0.038;
    p.headGroup.rotation.y = THREE.MathUtils.damp(p.headGroup.rotation.y, 0, 10, delta);
  }
}

function buildBusinessGroup(
  biz: BusinessRecord,
  contactTex: THREE.CanvasTexture,
  windowMat: THREE.MeshStandardMaterial,
  maxAnisotropy: number,
  personAssets: ShopPersonAssets,
  shopPeople: ShopPersonActor[],
  shopBeacons: THREE.Object3D[],
  bizIndex: number,
  disposables: { dispose: () => void }[],
): THREE.Group {
  const g = new THREE.Group();
  const isHotel = biz.category === 'hotel';
  const isShop = biz.category === 'shop';
  const isCafe = biz.category === 'cafe';
  const accentHex = biz.accentColor || '#f59e0b';

  const facadeMat = new THREE.MeshStandardMaterial({
    color: isHotel ? 0x1e293b : isShop ? 0x182230 : isCafe ? 0x2b1d16 : 0x1e2530,
    roughness: 0.48,
    metalness: 0.25,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xe7dfd3,
    roughness: 0.42,
    metalness: 0.08,
  });
  const interiorWallMat = new THREE.MeshStandardMaterial({
    color: 0xfbf3e4,
    emissive: 0x523c1f,
    emissiveIntensity: 0.42,
    roughness: 0.65,
  });
  const interiorFloorMat = new THREE.MeshStandardMaterial({
    color: 0xf5ead6,
    emissive: 0x3b2a14,
    emissiveIntensity: 0.26,
    roughness: 0.32,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.26,
    metalness: 0.5,
  });
  const neonGlowMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.55,
    roughness: 0.2,
    metalness: 0.2,
  });
  const warmLedMat = new THREE.MeshStandardMaterial({
    color: 0xfff7d6,
    emissive: 0xffe082,
    emissiveIntensity: 1.95,
    roughness: 0.15,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xcbeafe,
    roughness: 0.08,
    metalness: 0.28,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6e4120, roughness: 0.72, metalness: 0.06 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35, metalness: 0.65 });
  const awningTex = createStripedAwningTexture(accentHex, maxAnisotropy);
  const awningMat = new THREE.MeshStandardMaterial({
    map: awningTex,
    roughness: 0.52,
    metalness: 0.06,
  });
  disposables.push(
    facadeMat,
    deckMat,
    interiorWallMat,
    interiorFloorMat,
    accentMat,
    neonGlowMat,
    warmLedMat,
    glassMat,
    woodMat,
    trimMat,
    awningTex,
    awningMat,
  );

  const shGeom = new THREE.PlaneGeometry(11.0, 10.2);
  const shMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: 0.52 });
  const sh = new THREE.Mesh(shGeom, shMat);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  g.add(sh);
  disposables.push(shGeom, shMat);

  // Bright terrazzo commercial plaza deck + glowing front step & entrance runner
  const deckGeom = new THREE.BoxGeometry(8.8, 0.35, 8.0);
  const deck = new THREE.Mesh(deckGeom, deckMat);
  deck.position.set(0, 0.175, 0.2);
  deck.receiveShadow = true;
  g.add(deck);

  const stepGlowGeom = new THREE.BoxGeometry(8.82, 0.09, 0.12);
  const stepGlow = new THREE.Mesh(stepGlowGeom, neonGlowMat);
  stepGlow.position.set(0, 0.16, 4.22);
  const runnerGeom = new THREE.BoxGeometry(2.15, 0.03, 2.2);
  const runner = new THREE.Mesh(runnerGeom, accentMat);
  runner.position.set(0, 0.365, 3.18);
  g.add(stepGlow, runner);
  disposables.push(deckGeom, stepGlowGeom, runnerGeom);

  // Open-front illuminated ground-floor showroom (y: 0.35 .. 3.95)
  const showFloorGeom = new THREE.BoxGeometry(7.2, 0.04, 5.25);
  const showFloor = new THREE.Mesh(showFloorGeom, interiorFloorMat);
  showFloor.position.set(0, 0.368, -0.48);

  const backWallGeom = new THREE.BoxGeometry(7.8, 3.6, 0.32);
  const backWall = new THREE.Mesh(backWallGeom, interiorWallMat);
  backWall.position.set(0, 2.15, -3.15);
  backWall.castShadow = true;
  backWall.receiveShadow = true;

  const sideWallGeom = new THREE.BoxGeometry(0.32, 3.6, 5.45);
  const leftWall = new THREE.Mesh(sideWallGeom, interiorWallMat);
  leftWall.position.set(-3.74, 2.15, -0.5);
  leftWall.castShadow = true;
  const rightWall = new THREE.Mesh(sideWallGeom, interiorWallMat);
  rightWall.position.set(3.74, 2.15, -0.5);
  rightWall.castShadow = true;

  const midSlabGeom = new THREE.BoxGeometry(7.85, 0.28, 5.6);
  const midSlab = new THREE.Mesh(midSlabGeom, facadeMat);
  midSlab.position.set(0, 3.96, -0.5);
  midSlab.castShadow = true;

  // Warm interior ceiling LED strips making the inside glow through panoramic glass
  const ledBarGeom = new THREE.BoxGeometry(5.8, 0.07, 0.32);
  const led1 = new THREE.Mesh(ledBarGeom, warmLedMat);
  led1.position.set(0, 3.8, -1.35);
  const led2 = new THREE.Mesh(ledBarGeom, warmLedMat);
  led2.position.set(0, 3.8, 0.85);
  g.add(showFloor, backWall, leftWall, rightWall, midSlab, led1, led2);
  disposables.push(showFloorGeom, backWallGeom, sideWallGeom, midSlabGeom, ledBarGeom);

  // Illuminated interior counter, glowing menu wall & window displays visible through the glass
  const counterGeom = new THREE.BoxGeometry(3.8, 1.0, 0.72);
  const counter = new THREE.Mesh(counterGeom, woodMat);
  counter.position.set(0, 0.87, -2.18);
  const counterTopGeom = new THREE.BoxGeometry(3.96, 0.1, 0.84);
  const counterTop = new THREE.Mesh(counterTopGeom, accentMat);
  counterTop.position.set(0, 1.4, -2.18);
  const counterLedGeom = new THREE.BoxGeometry(3.6, 0.08, 0.06);
  const counterLed = new THREE.Mesh(counterLedGeom, neonGlowMat);
  counterLed.position.set(0, 0.5, -1.8);
  g.add(counter, counterTop, counterLed);
  disposables.push(counterGeom, counterTopGeom, counterLedGeom);

  const interiorMenuTex = createMenuBoardTexture(biz.name, CATEGORY_LABELS[biz.category], accentHex, maxAnisotropy);
  const interiorMenuGeom = new THREE.PlaneGeometry(4.4, 1.55);
  const interiorMenuMat = new THREE.MeshBasicMaterial({ map: interiorMenuTex });
  const interiorMenu = new THREE.Mesh(interiorMenuGeom, interiorMenuMat);
  interiorMenu.position.set(0, 2.48, -2.97);
  g.add(interiorMenu);
  disposables.push(interiorMenuTex, interiorMenuGeom, interiorMenuMat);

  // Left & Right Showcase Display Tables inside the glass windows
  const dispBaseGeom = new THREE.BoxGeometry(1.15, 0.72, 1.15);
  const dispItemGeom = new THREE.BoxGeometry(0.42, 0.34, 0.42);
  disposables.push(dispBaseGeom, dispItemGeom);
  [-2.35, 2.35].forEach((dx, idx) => {
    const table = new THREE.Mesh(dispBaseGeom, woodMat);
    table.position.set(dx, 0.73, -0.35);
    const topItem = new THREE.Mesh(dispItemGeom, idx === 0 ? neonGlowMat : accentMat);
    topItem.position.set(dx, 1.26, -0.35);
    g.add(table, topItem);
  });

  // Panoramic Transparent Glass Storefront + Open Glowing Central Portal (z = 2.18)
  const glassPaneGeom = new THREE.BoxGeometry(2.45, 3.15, 0.06);
  const leftGlass = new THREE.Mesh(glassPaneGeom, glassMat);
  leftGlass.position.set(-2.38, 1.98, 2.18);
  const rightGlass = new THREE.Mesh(glassPaneGeom, glassMat);
  rightGlass.position.set(2.38, 1.98, 2.18);

  const sillGeom = new THREE.BoxGeometry(2.55, 0.28, 0.22);
  const leftSill = new THREE.Mesh(sillGeom, trimMat);
  leftSill.position.set(-2.38, 0.5, 2.18);
  const rightSill = new THREE.Mesh(sillGeom, trimMat);
  rightSill.position.set(2.38, 0.5, 2.18);

  const outerPostGeom = new THREE.BoxGeometry(0.2, 3.5, 0.24);
  const leftOuterPost = new THREE.Mesh(outerPostGeom, trimMat);
  leftOuterPost.position.set(-3.65, 2.1, 2.18);
  const rightOuterPost = new THREE.Mesh(outerPostGeom, trimMat);
  rightOuterPost.position.set(3.65, 2.1, 2.18);

  // Glowing Neon Entrance Arch Framing the Open Center Doorway (x: -1.05 .. +1.05)
  const portalPostGeom = new THREE.BoxGeometry(0.22, 3.45, 0.28);
  const portalLeft = new THREE.Mesh(portalPostGeom, neonGlowMat);
  portalLeft.position.set(-1.12, 2.08, 2.22);
  const portalRight = new THREE.Mesh(portalPostGeom, neonGlowMat);
  portalRight.position.set(1.12, 2.08, 2.22);
  const portalBeamGeom = new THREE.BoxGeometry(2.68, 0.3, 0.36);
  const portalBeam = new THREE.Mesh(portalBeamGeom, neonGlowMat);
  portalBeam.position.set(0, 3.68, 2.24);

  // Two open glass doors swung outward at ±52°
  const openDoorGeom = new THREE.BoxGeometry(0.82, 2.75, 0.05);
  const openDoorLeft = new THREE.Mesh(openDoorGeom, glassMat);
  openDoorLeft.position.set(-1.26, 1.75, 2.52);
  openDoorLeft.rotation.y = -0.92;
  const openDoorRight = new THREE.Mesh(openDoorGeom, glassMat);
  openDoorRight.position.set(1.26, 1.75, 2.52);
  openDoorRight.rotation.y = 0.92;

  g.add(
    leftGlass,
    rightGlass,
    leftSill,
    rightSill,
    leftOuterPost,
    rightOuterPost,
    portalLeft,
    portalRight,
    portalBeam,
    openDoorLeft,
    openDoorRight,
  );
  disposables.push(glassPaneGeom, sillGeom, outerPostGeom, portalPostGeom, portalBeamGeom, openDoorGeom);

  // Upper Story + Corner Glowing LED Columns + Bold Striped Canopy
  const upperH = isHotel ? 3.5 : isShop ? 2.1 : 1.55;
  const upperBodyGeom = new THREE.BoxGeometry(7.75, upperH, 5.45);
  const upperBody = new THREE.Mesh(upperBodyGeom, facadeMat);
  upperBody.position.set(0, 4.1 + upperH / 2, -0.5);
  upperBody.castShadow = true;
  upperBody.receiveShadow = true;
  g.add(upperBody);

  const roofRimGeom = new THREE.BoxGeometry(8.15, 0.28, 5.85);
  const roofRim = new THREE.Mesh(roofRimGeom, neonGlowMat);
  roofRim.position.set(0, 4.1 + upperH + 0.14, -0.5);
  g.add(roofRim);

  const cornerLedGeom = new THREE.BoxGeometry(0.18, 3.6 + upperH, 0.22);
  [-3.82, 3.82].forEach((cx) => {
    const col = new THREE.Mesh(cornerLedGeom, neonGlowMat);
    col.position.set(cx, 0.35 + (3.6 + upperH) / 2, 2.22);
    g.add(col);
  });
  disposables.push(upperBodyGeom, roofRimGeom, cornerLedGeom);

  // Striped Canopy Awning across front
  const awningGeom = new THREE.BoxGeometry(7.5, 0.18, 1.75);
  const awning = new THREE.Mesh(awningGeom, awningMat);
  awning.position.set(0, 3.82, 3.0);
  awning.rotation.x = 0.22;
  awning.castShadow = true;
  const underAwningLedGeom = new THREE.BoxGeometry(7.2, 0.06, 0.12);
  const underAwningLed = new THREE.Mesh(underAwningLedGeom, warmLedMat);
  underAwningLed.position.set(0, 3.62, 2.45);
  g.add(awning, underAwningLed);
  disposables.push(awningGeom, underAwningLedGeom);

  // Upper glowing storefront windows
  const upperWinGeom = new THREE.BoxGeometry(1.5, 1.02, 0.16);
  disposables.push(upperWinGeom);
  const upperWinY = isHotel ? [4.95, 6.65] : [4.1 + upperH * 0.52];
  upperWinY.forEach((wy) => {
    [-2.2, 0, 2.2].forEach((wx) => {
      const w = new THREE.Mesh(upperWinGeom, windowMat);
      w.position.set(wx, wy, 2.24);
      g.add(w);
    });
  });

  // Outdoor Patio / Display Pedestals (clear of center doorway x ∈ [-1.25, +1.25])
  if (isCafe || biz.category === 'restaurant') {
    const tableGeom = new THREE.CylinderGeometry(0.55, 0.55, 0.08, 12);
    const poleGeom = new THREE.CylinderGeometry(0.05, 0.05, 1.85, 8);
    const umbGeom = new THREE.ConeGeometry(1.1, 0.48, 8);
    const tableLampGeom = new THREE.CylinderGeometry(0.1, 0.12, 0.22, 8);
    disposables.push(tableGeom, poleGeom, umbGeom, tableLampGeom);

    [-2.75, 2.75].forEach((tx) => {
      const table = new THREE.Mesh(tableGeom, woodMat);
      table.position.set(tx, 0.85, 3.3);
      const leg = new THREE.Mesh(poleGeom, trimMat);
      leg.position.set(tx, 1.3, 3.3);
      const umb = new THREE.Mesh(umbGeom, awningMat);
      umb.position.set(tx, 2.32, 3.3);
      const lamp = new THREE.Mesh(tableLampGeom, warmLedMat);
      lamp.position.set(tx + 0.18, 1.0, 3.3);
      g.add(table, leg, umb, lamp);
    });
  } else {
    const pedGeom = new THREE.BoxGeometry(0.7, 1.35, 0.7);
    const cubeGeom = new THREE.OctahedronGeometry(0.28, 0);
    disposables.push(pedGeom, cubeGeom);
    [-2.95, 2.95].forEach((dx) => {
      const ped = new THREE.Mesh(pedGeom, trimMat);
      ped.position.set(dx, 1.02, 3.15);
      const cube = new THREE.Mesh(cubeGeom, neonGlowMat);
      cube.position.set(dx, 1.98, 3.15);
      g.add(ped, cube);
      shopBeacons.push(cube);
    });
  }

  // Grand Illuminated Rooftop Marquee Sign + Spinning Commercial Crown Beacon
  const billY = 4.1 + upperH + 1.65;
  const billTex = createBusinessBillboardTexture(
    biz.name,
    CATEGORY_LABELS[biz.category],
    biz.instagramHandle,
    accentHex,
    maxAnisotropy,
    biz.logoDataUrl || biz.photoDataUrl,
  );
  const boardFrameGeom = new THREE.BoxGeometry(7.0, 2.8, 0.24);
  const boardFrame = new THREE.Mesh(boardFrameGeom, neonGlowMat);
  boardFrame.position.set(0, billY, 1.98);
  g.add(boardFrame);

  const billGeom = new THREE.PlaneGeometry(6.55, 2.48);
  const billMat = new THREE.MeshBasicMaterial({ map: billTex, side: THREE.DoubleSide });
  const bill = new THREE.Mesh(billGeom, billMat);
  bill.position.set(0, billY, 2.12);
  g.add(bill);

  const crownGeom = new THREE.OctahedronGeometry(0.62, 0);
  const crown = new THREE.Mesh(crownGeom, neonGlowMat);
  crown.position.set(0, billY + 2.05, 1.98);
  g.add(crown);
  shopBeacons.push(crown);
  disposables.push(billTex, boardFrameGeom, billGeom, billMat, crownGeom);

  // Animated 3D People INSIDE the shop + Animated Customers WALKING IN & OUT
  // 1) Staff behind counter
  const staffRig = createShopPersonMesh(personAssets, bizIndex, { isStaff: true, scale: 1.02 });
  staffRig.root.position.set(0, 0.38, -2.62);
  staffRig.root.rotation.y = 0;
  g.add(staffRig.root);
  shopPeople.push({
    ...staffRig,
    mode: 'idle',
    phase: bizIndex * 1.1,
    walkPhase: 0,
    baseY: 0.38,
    speed: 0,
    waypointIdx: 0,
    segT: 0,
    pauseTimer: 0,
  });

  // 2) Inside browsers clearly visible through the left & right glass storefront windows
  const browserSpots: { x: number; z: number; yaw: number; phaseOffset: number }[] = [
    { x: -1.55, z: 0.55, yaw: -0.9, phaseOffset: 0.7 },
    { x: 1.55, z: -0.65, yaw: 1.1, phaseOffset: 2.1 },
  ];
  browserSpots.forEach((spot, bi) => {
    const rig = createShopPersonMesh(personAssets, bizIndex * 3 + bi + 1, { hasBag: bi === 1, scale: 1.0 });
    rig.root.position.set(spot.x, 0.38, spot.z);
    rig.root.rotation.y = spot.yaw;
    g.add(rig.root);
    shopPeople.push({
      ...rig,
      mode: 'idle',
      phase: bizIndex * 1.7 + spot.phaseOffset,
      walkPhase: 0,
      baseY: 0.38,
      speed: 0,
      waypointIdx: 0,
      segT: 0,
      pauseTimer: 0,
    });
  });

  // 3) Three animated shoppers continuously walking in through the open portal, browsing inside, and exiting back out
  const walkerPaths: ShopWaypoint[][] = [
    [
      { x: -3.5, z: 5.1, pause: 0 },
      { x: -0.42, z: 3.75, pause: 0 },
      { x: -0.35, z: 1.95, pause: 0 },
      { x: -0.65, z: -1.1, pause: 2.4, faceYaw: Math.PI },
      { x: 0.9, z: 0.65, pause: 1.6, faceYaw: Math.PI / 2 },
      { x: 0.38, z: 1.95, pause: 0 },
      { x: 0.45, z: 3.75, pause: 0 },
      { x: 3.5, z: 5.1, pause: 0 },
      { x: 0, z: 5.55, pause: 0 },
    ],
    [
      { x: 3.5, z: 5.25, pause: 0 },
      { x: 0.42, z: 3.75, pause: 0 },
      { x: 0.35, z: 1.95, pause: 0 },
      { x: 1.15, z: 0.75, pause: 1.9, faceYaw: Math.PI / 2 },
      { x: 0.25, z: -1.15, pause: 2.3, faceYaw: Math.PI },
      { x: -0.38, z: 1.95, pause: 0 },
      { x: -0.45, z: 3.75, pause: 0 },
      { x: -3.5, z: 5.25, pause: 0 },
      { x: 0, z: 5.65, pause: 0 },
    ],
    [
      { x: -3.2, z: 4.95, pause: 0 },
      { x: -0.22, z: 3.6, pause: 0 },
      { x: -0.2, z: 1.95, pause: 0 },
      { x: -1.25, z: 0.9, pause: 1.8, faceYaw: -Math.PI / 2 },
      { x: -0.25, z: -0.95, pause: 2.0, faceYaw: Math.PI },
      { x: 0.22, z: 1.95, pause: 0 },
      { x: 0.25, z: 3.6, pause: 0 },
      { x: 3.2, z: 4.95, pause: 0 },
      { x: 0, z: 5.4, pause: 0 },
    ],
  ];

  walkerPaths.forEach((wps, wi) => {
    const startWpIdx = (wi * 3) % wps.length;
    const startWp = wps[startWpIdx];
    const rig = createShopPersonMesh(personAssets, bizIndex * 4 + wi + 2, {
      hasBag: wi !== 0,
      scale: 1.0,
    });
    rig.root.position.set(startWp.x, computeDeckStepElevation(startWp.z), startWp.z);
    g.add(rig.root);
    shopPeople.push({
      ...rig,
      mode: 'walker',
      phase: bizIndex * 0.9 + wi * 2.1,
      walkPhase: wi * 1.4,
      baseY: 0.35,
      speed: 1.55 + (wi % 2) * 0.28,
      waypoints: wps,
      waypointIdx: startWpIdx,
      segT: 0.15 * wi,
      pauseTimer: 0,
      isExteriorStep: true,
    });
  });

  const proxyGeom = new THREE.BoxGeometry(8.8, billY + 2.2, 8.0);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxy = new THREE.Mesh(proxyGeom, proxyMat);
  proxy.position.y = (billY + 2.2) / 2;
  proxy.layers.set(1);
  proxy.userData = { type: 'business', id: biz.id };
  g.add(proxy);
  disposables.push(proxyGeom, proxyMat);

  return g;
}

/**
 * Full-scale Architectural Mosque Complex (صحن وأروقة، قبة رئيسية، قباب جانبية، مئذنة شامخة، نافورة وضوء)
 */
function buildMosqueComplex(
  ablaqTex: THREE.CanvasTexture,
  waterMat: THREE.Material,
  goldMat: THREE.Material,
  disposables: { dispose: () => void }[],
): THREE.Group {
  const g = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xf0e4cf, map: ablaqTex, roughness: 0.78 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4ebd9, roughness: 0.75 });
  const emeraldDomeMat = new THREE.MeshStandardMaterial({ color: 0x1e6b52, roughness: 0.35, metalness: 0.35 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c371d, roughness: 0.78 });
  disposables.push(stoneMat, creamMat, emeraldDomeMat, woodMat);

  // Raised marble mosque platform
  const plinthGeom = new THREE.BoxGeometry(12.2, 0.32, 11.4);
  const plinth = new THREE.Mesh(plinthGeom, creamMat);
  plinth.position.y = 0.16;
  plinth.receiveShadow = true;
  g.add(plinth);
  disposables.push(plinthGeom);

  // Main Prayer Hall (حرم الجامع)
  const hallGeom = new THREE.BoxGeometry(10.6, 4.4, 6.2);
  const hall = new THREE.Mesh(hallGeom, stoneMat);
  hall.position.set(0, 2.52, -2.0);
  hall.castShadow = true;
  hall.receiveShadow = true;
  g.add(hall);
  disposables.push(hallGeom);

  // Arched Entrance Portal (بوابة المسجد)
  const portalGeom = new THREE.BoxGeometry(2.6, 3.6, 0.8);
  const portal = new THREE.Mesh(portalGeom, goldMat);
  portal.position.set(0, 2.1, 1.3);
  const doorGeom = new THREE.BoxGeometry(1.7, 2.7, 0.9);
  const door = new THREE.Mesh(doorGeom, woodMat);
  door.position.set(0, 1.65, 1.34);
  g.add(portal, door);
  disposables.push(portalGeom, doorGeom);

  // Central Drum & Grand Dome
  const drumGeom = new THREE.CylinderGeometry(2.65, 2.75, 1.1, 20);
  const drum = new THREE.Mesh(drumGeom, creamMat);
  drum.position.set(0, 5.2, -2.0);
  const mainDomeGeom = new THREE.SphereGeometry(2.65, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const mainDome = new THREE.Mesh(mainDomeGeom, goldMat);
  mainDome.position.set(0, 5.75, -2.0);
  const poleGeom = new THREE.CylinderGeometry(0.06, 0.08, 1.35, 8);
  const pole = new THREE.Mesh(poleGeom, goldMat);
  pole.position.set(0, 8.95, -2.0);
  const crescentGeom = new THREE.TorusGeometry(0.32, 0.06, 8, 16, Math.PI * 1.45);
  const crescent = new THREE.Mesh(crescentGeom, goldMat);
  crescent.position.set(0, 9.75, -2.0);
  crescent.rotation.z = 0.5;
  g.add(drum, mainDome, pole, crescent);
  disposables.push(drumGeom, mainDomeGeom, poleGeom, crescentGeom);

  // Side Domes
  const sideDomeGeom = new THREE.SphereGeometry(1.25, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  disposables.push(sideDomeGeom);
  [-3.6, 3.6].forEach((dx) => {
    const sd = new THREE.Mesh(sideDomeGeom, emeraldDomeMat);
    sd.position.set(dx, 4.72, -2.0);
    g.add(sd);
  });

  // Tall Syrian Octagonal Minaret
  const minBaseGeom = new THREE.BoxGeometry(1.9, 4.8, 1.9);
  const minBase = new THREE.Mesh(minBaseGeom, stoneMat);
  minBase.position.set(4.8, 2.72, 2.2);
  minBase.castShadow = true;
  const minShaftGeom = new THREE.CylinderGeometry(0.68, 0.84, 6.2, 8);
  const minShaft = new THREE.Mesh(minShaftGeom, creamMat);
  minShaft.position.set(4.8, 8.2, 2.2);
  minShaft.castShadow = true;
  const balcGeom = new THREE.CylinderGeometry(1.18, 0.92, 0.45, 8);
  const balc = new THREE.Mesh(balcGeom, goldMat);
  balc.position.set(4.8, 9.8, 2.2);
  const minCapGeom = new THREE.ConeGeometry(0.76, 1.85, 8);
  const minCap = new THREE.Mesh(minCapGeom, emeraldDomeMat);
  minCap.position.set(4.8, 12.15, 2.2);
  const minFinial = new THREE.Mesh(poleGeom, goldMat);
  minFinial.scale.set(0.7, 0.75, 0.7);
  minFinial.position.set(4.8, 13.45, 2.2);
  g.add(minBase, minShaft, balc, minCap, minFinial);
  disposables.push(minBaseGeom, minShaftGeom, balcGeom, minCapGeom);

  // Courtyard Arcade Colonnade & Ablution Fountain (صحن الجامع والبركة)
  const colGeom = new THREE.CylinderGeometry(0.18, 0.22, 3.0, 10);
  const lintelGeom = new THREE.BoxGeometry(9.6, 0.42, 0.6);
  disposables.push(colGeom, lintelGeom);
  [-4.4, -2.2, 0, 2.2, 4.4].forEach((cx) => {
    const col = new THREE.Mesh(colGeom, creamMat);
    col.position.set(cx, 1.82, 4.9);
    g.add(col);
  });
  const frontArcade = new THREE.Mesh(lintelGeom, stoneMat);
  frontArcade.position.set(0, 3.45, 4.9);
  g.add(frontArcade);

  const wuduBasinGeom = new THREE.CylinderGeometry(1.35, 1.5, 0.55, 8);
  const wuduBasin = new THREE.Mesh(wuduBasinGeom, creamMat);
  wuduBasin.position.set(-1.2, 0.55, 3.2);
  const wuduWaterGeom = new THREE.CylinderGeometry(1.12, 1.12, 0.58, 8);
  const wuduWater = new THREE.Mesh(wuduWaterGeom, waterMat);
  wuduWater.position.set(-1.2, 0.56, 3.2);
  g.add(wuduBasin, wuduWater);
  disposables.push(wuduBasinGeom, wuduWaterGeom);

  return g;
}

/**
 * Full Public Swimming Pool & Aquatic Pavilion (المسبح العام، مظلات، كراسي تشمس، ومبنى النادي)
 */
function buildSwimmingPoolComplex(
  waterMat: THREE.Material,
  accentMat: THREE.Material,
  disposables: { dispose: () => void }[],
): THREE.Group {
  const g = new THREE.Group();

  const tileDeckMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.08 });
  const rimTileMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.15 });
  const cabanaMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.75 });
  const loungeMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.8 });
  const umbMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.7 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.9 });
  disposables.push(tileDeckMat, rimTileMat, cabanaMat, woodMat, loungeMat, umbMat, chromeMat);

  // Raised Pool Deck
  const deckGeom = new THREE.BoxGeometry(12.6, 0.32, 11.2);
  const deck = new THREE.Mesh(deckGeom, tileDeckMat);
  deck.position.y = 0.16;
  deck.receiveShadow = true;
  g.add(deck);
  disposables.push(deckGeom);

  // Pool Coping Frame + Shimmering Pool Water
  const copingGeom = new THREE.BoxGeometry(8.8, 0.24, 5.8);
  const coping = new THREE.Mesh(copingGeom, rimTileMat);
  coping.position.set(-1.2, 0.38, 0.8);
  const poolWaterGeom = new THREE.BoxGeometry(8.1, 0.28, 5.1);
  const poolWater = new THREE.Mesh(poolWaterGeom, waterMat);
  poolWater.position.set(-1.2, 0.39, 0.8);
  g.add(coping, poolWater);
  disposables.push(copingGeom, poolWaterGeom);

  // Lane Float Divider
  const laneGeom = new THREE.CylinderGeometry(0.06, 0.06, 7.8, 8);
  const lane = new THREE.Mesh(laneGeom, loungeMat);
  lane.rotation.z = Math.PI / 2;
  lane.position.set(-1.2, 0.54, 0.8);
  g.add(lane);
  disposables.push(laneGeom);

  // Diving Board + Chrome Ladder
  const boardGeom = new THREE.BoxGeometry(1.6, 0.1, 0.55);
  const board = new THREE.Mesh(boardGeom, cabanaMat);
  board.position.set(-5.3, 0.85, 0.8);
  const boardStandGeom = new THREE.BoxGeometry(0.4, 0.45, 0.45);
  const boardStand = new THREE.Mesh(boardStandGeom, chromeMat);
  boardStand.position.set(-5.7, 0.6, 0.8);
  g.add(board, boardStand);
  disposables.push(boardGeom, boardStandGeom);

  // Cabana / Changing & Cafe Pavilion Building
  const cabBodyGeom = new THREE.BoxGeometry(10.8, 3.2, 3.1);
  const cabBody = new THREE.Mesh(cabBodyGeom, cabanaMat);
  cabBody.position.set(0, 1.9, -3.7);
  cabBody.castShadow = true;
  const cabRoofGeom = new THREE.BoxGeometry(11.4, 0.32, 3.8);
  const cabRoof = new THREE.Mesh(cabRoofGeom, accentMat);
  cabRoof.position.set(0, 3.65, -3.5);
  const cabDoorGeom = new THREE.BoxGeometry(1.1, 2.2, 0.16);
  disposables.push(cabBodyGeom, cabRoofGeom, cabDoorGeom);
  [-3.2, 0, 3.2].forEach((dx) => {
    const d = new THREE.Mesh(cabDoorGeom, woodMat);
    d.position.set(dx, 1.4, -2.14);
    g.add(d);
  });
  g.add(cabBody, cabRoof);

  // Sun Loungers & Parasol Umbrellas
  const chairGeom = new THREE.BoxGeometry(0.8, 0.25, 1.75);
  const poleGeom = new THREE.CylinderGeometry(0.04, 0.04, 2.1, 8);
  const umbGeom = new THREE.ConeGeometry(1.05, 0.45, 8);
  disposables.push(chairGeom, poleGeom, umbGeom);
  [
    [-3.6, 4.5],
    [-1.4, 4.5],
    [1.0, 4.5],
    [4.4, 0.8],
  ].forEach(([lx, lz], idx) => {
    const ch = new THREE.Mesh(chairGeom, loungeMat);
    ch.position.set(lx, 0.45, lz);
    g.add(ch);
    if (idx % 2 === 0) {
      const p = new THREE.Mesh(poleGeom, chromeMat);
      p.position.set(lx + 0.65, 1.35, lz);
      const u = new THREE.Mesh(umbGeom, idx === 0 ? umbMat : rimTileMat);
      u.position.set(lx + 0.65, 2.45, lz);
      g.add(p, u);
    }
  });

  return g;
}

/**
 * Heritage Cafe / Cultural House Pavilion (South-West Quadrant) & Artisan Fountain Bazaar (South-East Quadrant)
 */
function buildHeritagePavilion(
  ablaqTex: THREE.CanvasTexture,
  accentMat: THREE.Material,
  disposables: { dispose: () => void }[],
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xeee0c9, map: ablaqTex, roughness: 0.8 });
  const roofWoodMat = new THREE.MeshStandardMaterial({ color: 0x613b1f, roughness: 0.78 });
  const fabricMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.85 });
  disposables.push(stoneMat, roofWoodMat, fabricMat);

  const deckGeom = new THREE.BoxGeometry(10.5, 0.28, 9.2);
  const deck = new THREE.Mesh(deckGeom, stoneMat);
  deck.position.y = 0.14;
  g.add(deck);
  disposables.push(deckGeom);

  const hallGeom = new THREE.BoxGeometry(7.6, 3.6, 4.8);
  const hall = new THREE.Mesh(hallGeom, stoneMat);
  hall.position.set(0, 2.08, -1.4);
  hall.castShadow = true;
  const roofGeom = new THREE.BoxGeometry(8.6, 0.35, 6.2);
  const roof = new THREE.Mesh(roofGeom, accentMat);
  roof.position.set(0, 4.05, -0.8);
  const awningGeom = new THREE.BoxGeometry(7.8, 0.22, 2.4);
  const awning = new THREE.Mesh(awningGeom, fabricMat);
  awning.position.set(0, 2.85, 2.0);
  awning.rotation.x = 0.18;
  g.add(hall, roof, awning);
  disposables.push(hallGeom, roofGeom, awningGeom);

  const colGeom = new THREE.CylinderGeometry(0.18, 0.22, 3.6, 8);
  const tblGeom = new THREE.CylinderGeometry(0.6, 0.6, 0.12, 10);
  const legGeom = new THREE.CylinderGeometry(0.08, 0.1, 0.75, 8);
  disposables.push(colGeom, tblGeom, legGeom);
  [-3.4, 0, 3.4].forEach((cx) => {
    const col = new THREE.Mesh(colGeom, stoneMat);
    col.position.set(cx, 2.08, 2.3);
    g.add(col);
  });
  [-2.2, 2.2].forEach((tx) => {
    const t = new THREE.Mesh(tblGeom, roofWoodMat);
    t.position.set(tx, 0.92, 2.5);
    const l = new THREE.Mesh(legGeom, stoneMat);
    l.position.set(tx, 0.52, 2.5);
    g.add(t, l);
  });

  return g;
}

function buildGardenBazaarSquare(
  waterMat: THREE.Material,
  accentMat: THREE.Material,
  disposables: { dispose: () => void }[],
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe6dac5, roughness: 0.82 });
  const kioskMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.76 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 });
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x3b7a3e, roughness: 0.85 });
  disposables.push(stoneMat, kioskMat, stripeMat, greenMat);

  // Tiered Garden Fountain
  const b1Geom = new THREE.CylinderGeometry(2.6, 2.8, 0.5, 12);
  const b1 = new THREE.Mesh(b1Geom, stoneMat);
  b1.position.set(0, 0.35, 0);
  const wGeom = new THREE.CylinderGeometry(2.25, 2.25, 0.52, 12);
  const w = new THREE.Mesh(wGeom, waterMat);
  w.position.set(0, 0.36, 0);
  const spireGeom = new THREE.CylinderGeometry(0.35, 0.6, 1.8, 10);
  const spire = new THREE.Mesh(spireGeom, accentMat);
  spire.position.set(0, 1.15, 0);
  g.add(b1, w, spire);
  disposables.push(b1Geom, wGeom, spireGeom);

  // Artisan Market Kiosks (أكشاك الميدان التراثية)
  const kBodyGeom = new THREE.BoxGeometry(2.5, 2.2, 1.8);
  const kRoofGeom = new THREE.ConeGeometry(1.9, 0.95, 4);
  disposables.push(kBodyGeom, kRoofGeom);
  [
    [-3.6, -3.5],
    [3.6, -3.5],
    [3.6, 3.5],
  ].forEach(([kx, kz], idx) => {
    const kb = new THREE.Mesh(kBodyGeom, kioskMat);
    kb.position.set(kx, 1.2, kz);
    kb.castShadow = true;
    const kr = new THREE.Mesh(kRoofGeom, idx % 2 === 0 ? stripeMat : accentMat);
    kr.rotation.y = Math.PI / 4;
    kr.position.set(kx, 2.75, kz);
    g.add(kb, kr);
  });

  // Garden Hedges
  const hedgeGeom = new THREE.BoxGeometry(3.2, 0.85, 0.8);
  disposables.push(hedgeGeom);
  [-3.8, 3.8].forEach((hz) => {
    const h = new THREE.Mesh(hedgeGeom, greenMat);
    h.position.set(-3.4, 0.5, hz === -3.8 ? 3.8 : 0);
    if (hz > 0) h.scale.set(0.7, 1, 0.8);
    g.add(h);
  });

  return g;
}

/**
 * Full-scale Architectural Centerpiece Landmark of Each Governorate inside the Grand Esplanade
 */
function addGovernorateCenterLandmark(
  govId: GovernorateId,
  accentColor: string,
  ablaqTex: THREE.CanvasTexture,
  plazaTex: THREE.CanvasTexture,
  waterMat: THREE.MeshStandardMaterial,
  group: THREE.Group,
  animatedObjects: THREE.Object3D[],
  disposables: { dispose: () => void }[],
) {
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xefe3ce, map: ablaqTex, roughness: 0.78 });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x3b3d44, roughness: 0.76 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.3, metalness: 0.65 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.82 });
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x3f7a44, roughness: 0.85 });
  disposables.push(stoneMat, darkStoneMat, accentMat, woodMat, greenMat);

  // HUGE 42m x 42m Tiled Grand Civic Esplanade (cleanly above all avenue/loop roads)
  const plazaBaseGeom = new THREE.BoxGeometry(42, 0.3, 42);
  const plazaBaseMat = new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.78, metalness: 0.05 });
  const plazaBase = new THREE.Mesh(plazaBaseGeom, plazaBaseMat);
  plazaBase.position.y = 0.15;
  plazaBase.receiveShadow = true;
  group.add(plazaBase);

  const curbGeom = new THREE.BoxGeometry(43.2, 0.24, 43.2);
  const curb = new THREE.Mesh(curbGeom, darkStoneMat);
  curb.position.y = 0.12;
  curb.receiveShadow = true;
  group.add(curb);
  disposables.push(plazaBaseGeom, plazaBaseMat, curbGeom);

  // 1. North-West Quadrant: Full Architectural Grand Mosque
  const mosque = buildMosqueComplex(ablaqTex, waterMat, accentMat, disposables);
  mosque.position.set(-14.2, 0.12, -13.8);
  group.add(mosque);

  // 2. North-East Quadrant: Full Public Swimming Pool & Aquatic Pavilion
  const poolComplex = buildSwimmingPoolComplex(waterMat, accentMat, disposables);
  poolComplex.position.set(14.2, 0.12, -13.8);
  group.add(poolComplex);

  // 3. South-West Quadrant: Heritage Cultural Pavilion & Cafe Terrace
  const heritageHall = buildHeritagePavilion(ablaqTex, accentMat, disposables);
  heritageHall.position.set(-14.2, 0.12, 13.8);
  group.add(heritageHall);

  // 4. South-East Quadrant: Fountain Park & Artisan Market Kiosks
  const bazaar = buildGardenBazaarSquare(waterMat, accentMat, disposables);
  bazaar.position.set(14.2, 0.12, 13.8);
  group.add(bazaar);

  // 5. Central Monumental Architectural Complex (Governorate-specific full structures)
  const centerGroup = new THREE.Group();
  centerGroup.position.set(0, 0.14, -0.5);
  group.add(centerGroup);

  if (govId === 'hama') {
    // Full Hama Orontes Stone Channel + Aqueduct Bridge + Twin Giant Rotating Norias + Riverside Pavilion
    const canalGeom = new THREE.BoxGeometry(15.5, 0.24, 5.4);
    const canal = new THREE.Mesh(canalGeom, waterMat);
    canal.position.set(0, 0.22, 0);
    centerGroup.add(canal);
    disposables.push(canalGeom);

    const pierGeom = new THREE.BoxGeometry(1.05, 6.2, 1.45);
    const beamGeom = new THREE.BoxGeometry(12.2, 0.75, 1.55);
    disposables.push(pierGeom, beamGeom);
    [-4.8, -1.6, 1.6, 4.8].forEach((px) => {
      const pier = new THREE.Mesh(pierGeom, stoneMat);
      pier.position.set(px, 3.1, -1.9);
      pier.castShadow = true;
      centerGroup.add(pier);
    });
    const topBeam = new THREE.Mesh(beamGeom, stoneMat);
    topBeam.position.set(0, 6.35, -1.9);
    centerGroup.add(topBeam);

    [-2.0, 2.0].forEach((wx) => {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(wx, 4.15, 0.2);
      const rimGeom = new THREE.TorusGeometry(3.35, 0.2, 8, 30);
      const rim = new THREE.Mesh(rimGeom, woodMat);
      wheelGroup.add(rim);
      disposables.push(rimGeom);

      const spokeGeom = new THREE.CylinderGeometry(0.07, 0.07, 6.6, 6);
      disposables.push(spokeGeom);
      for (let i = 0; i < 8; i++) {
        const sp = new THREE.Mesh(spokeGeom, woodMat);
        sp.rotation.z = (i * Math.PI) / 8;
        wheelGroup.add(sp);
      }
      const hubGeom = new THREE.CylinderGeometry(0.38, 0.38, 0.6, 12);
      const hub = new THREE.Mesh(hubGeom, accentMat);
      hub.rotation.x = Math.PI / 2;
      wheelGroup.add(hub);
      disposables.push(hubGeom);
      centerGroup.add(wheelGroup);
      animatedObjects.push(wheelGroup);
    });
  } else if (govId === 'aleppo') {
    // Full-scale Aleppo Citadel Mound + Viaduct Bridge + Twin Gate Towers
    const moundGeom = new THREE.CylinderGeometry(4.8, 7.2, 3.2, 18);
    const mound = new THREE.Mesh(moundGeom, stoneMat);
    mound.position.y = 1.6;
    mound.castShadow = true;
    const keepGeom = new THREE.BoxGeometry(5.6, 3.1, 4.8);
    const keep = new THREE.Mesh(keepGeom, darkStoneMat);
    keep.position.y = 4.6;
    keep.castShadow = true;
    const towerGeom = new THREE.BoxGeometry(1.5, 4.4, 1.5);
    const t1 = new THREE.Mesh(towerGeom, accentMat);
    t1.position.set(-1.35, 4.2, 2.8);
    const t2 = new THREE.Mesh(towerGeom, accentMat);
    t2.position.set(1.35, 4.2, 2.8);
    const bridgeGeom = new THREE.BoxGeometry(2.2, 0.45, 5.2);
    const bridge = new THREE.Mesh(bridgeGeom, stoneMat);
    bridge.position.set(0, 1.55, 5.2);
    bridge.rotation.x = -0.32;
    centerGroup.add(mound, keep, t1, t2, bridge);
    disposables.push(moundGeom, keepGeom, towerGeom, bridgeGeom);
  } else if (govId === 'damascus') {
    // Grand Umayyad Courtyard Arcade + Octagonal Treasury Dome + Marble Bahra
    const basinGeom = new THREE.CylinderGeometry(4.6, 5.0, 0.72, 8);
    const basin = new THREE.Mesh(basinGeom, stoneMat);
    basin.position.y = 0.36;
    const fWaterGeom = new THREE.CylinderGeometry(4.1, 4.1, 0.75, 8);
    const fWater = new THREE.Mesh(fWaterGeom, waterMat);
    fWater.position.y = 0.38;
    const colGeom = new THREE.CylinderGeometry(0.24, 0.28, 3.2, 10);
    disposables.push(basinGeom, fWaterGeom, colGeom);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const col = new THREE.Mesh(colGeom, stoneMat);
      col.position.set(Math.cos(ang) * 1.9, 2.1, Math.sin(ang) * 1.9);
      centerGroup.add(col);
    }
    const pavilionGeom = new THREE.CylinderGeometry(2.15, 2.15, 1.3, 8);
    const pavilion = new THREE.Mesh(pavilionGeom, stoneMat);
    pavilion.position.set(0, 4.1, 0);
    const domeGeom = new THREE.SphereGeometry(2.1, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const dome = new THREE.Mesh(domeGeom, accentMat);
    dome.position.set(0, 4.75, 0);
    const finialGeom = new THREE.OctahedronGeometry(0.55, 0);
    const finial = new THREE.Mesh(finialGeom, accentMat);
    finial.position.set(0, 7.2, 0);
    centerGroup.add(basin, fWater, pavilion, dome, finial);
    animatedObjects.push(finial);
    disposables.push(pavilionGeom, domeGeom, finialGeom);
  } else if (govId === 'homs') {
    // Full Homs New Clock Tower Square + Flanking Basalt Colonnade + Water Basin
    const poolGeom = new THREE.CylinderGeometry(4.6, 4.9, 0.55, 16);
    const pool = new THREE.Mesh(poolGeom, waterMat);
    pool.position.y = 0.28;
    const baseGeom = new THREE.BoxGeometry(3.8, 1.6, 3.8);
    const base = new THREE.Mesh(baseGeom, darkStoneMat);
    base.position.y = 0.9;
    const shaftGeom = new THREE.BoxGeometry(2.2, 6.2, 2.2);
    const shaft = new THREE.Mesh(shaftGeom, stoneMat);
    shaft.position.y = 4.7;
    shaft.castShadow = true;
    const dialGeom = new THREE.CylinderGeometry(0.82, 0.82, 2.45, 16);
    const dialMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 0.7 });
    const dial1 = new THREE.Mesh(dialGeom, dialMat);
    dial1.rotation.x = Math.PI / 2;
    dial1.position.y = 6.5;
    const dial2 = new THREE.Mesh(dialGeom, dialMat);
    dial2.rotation.z = Math.PI / 2;
    dial2.position.y = 6.5;
    const roofGeom = new THREE.ConeGeometry(1.7, 2.1, 4);
    const roof = new THREE.Mesh(roofGeom, accentMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 8.85;
    centerGroup.add(pool, base, shaft, dial1, dial2, roof);
    disposables.push(poolGeom, baseGeom, shaftGeom, dialGeom, dialMat, roofGeom);
  } else if (govId === 'rif-dimashq') {
    // Maaloula Cliff Monastery Terraces + Mountain Spring Pool + Bloudan Cedars
    const rockGeom = new THREE.ConeGeometry(4.4, 6.8, 7);
    const rock = new THREE.Mesh(rockGeom, stoneMat);
    rock.position.set(-1.6, 3.4, -0.8);
    rock.castShadow = true;
    const house1Geom = new THREE.BoxGeometry(2.6, 1.8, 2.2);
    const h1 = new THREE.Mesh(house1Geom, accentMat);
    h1.position.set(0.8, 2.1, 0.9);
    const h2 = new THREE.Mesh(house1Geom, stoneMat);
    h2.position.set(-0.2, 3.6, 0.5);
    const springGeom = new THREE.CylinderGeometry(4.4, 4.7, 0.65, 18);
    const spring = new THREE.Mesh(springGeom, waterMat);
    spring.position.set(1.2, 0.35, 1.2);
    const cedarGeom = new THREE.ConeGeometry(1.45, 5.2, 8);
    const cedar1 = new THREE.Mesh(cedarGeom, greenMat);
    cedar1.position.set(3.2, 2.6, -1.8);
    const cedar2 = new THREE.Mesh(cedarGeom, greenMat);
    cedar2.position.set(-3.4, 2.2, 2.0);
    centerGroup.add(rock, h1, h2, spring, cedar1, cedar2);
    disposables.push(rockGeom, house1Geom, springGeom, cedarGeom);
  } else if (govId === 'idlib') {
    // Dead Cities Basilica Stone Colonnade + Arch + Golden Olive Pavilion
    const colGeom = new THREE.CylinderGeometry(0.45, 0.54, 5.4, 10);
    const c1 = new THREE.Mesh(colGeom, stoneMat);
    c1.position.set(-3.0, 2.7, 0);
    const c2 = new THREE.Mesh(colGeom, stoneMat);
    c2.position.set(3.0, 2.7, 0);
    const c3 = new THREE.Mesh(colGeom, stoneMat);
    c3.position.set(-3.0, 2.7, -3.4);
    const c4 = new THREE.Mesh(colGeom, stoneMat);
    c4.position.set(3.0, 2.7, -3.4);
    const beamGeom = new THREE.BoxGeometry(7.6, 0.95, 4.6);
    const beam = new THREE.Mesh(beamGeom, stoneMat);
    beam.position.set(0, 5.85, -1.7);
    const treeGeom = new THREE.IcosahedronGeometry(2.1, 1);
    const tree = new THREE.Mesh(treeGeom, greenMat);
    tree.position.set(0, 7.6, -1.7);
    const emblemGeom = new THREE.OctahedronGeometry(0.95, 0);
    const emblem = new THREE.Mesh(emblemGeom, accentMat);
    emblem.position.set(0, 2.8, 0.8);
    centerGroup.add(c1, c2, c3, c4, beam, tree, emblem);
    animatedObjects.push(emblem);
    disposables.push(colGeom, beamGeom, treeGeom, emblemGeom);
  } else if (govId === 'latakia') {
    // Grand Harbor Pier + Towering Coastal Lighthouse + Promenade Fountain
    const basinGeom = new THREE.CylinderGeometry(4.5, 4.8, 0.65, 18);
    const basin = new THREE.Mesh(basinGeom, waterMat);
    basin.position.y = 0.32;
    const pierGeom = new THREE.BoxGeometry(3.6, 1.0, 3.6);
    const pier = new THREE.Mesh(pierGeom, darkStoneMat);
    pier.position.y = 0.7;
    const towerGeom = new THREE.CylinderGeometry(0.82, 1.48, 7.8, 16);
    const tower = new THREE.Mesh(towerGeom, stoneMat);
    tower.position.y = 4.6;
    tower.castShadow = true;
    const lanternGeom = new THREE.CylinderGeometry(0.88, 0.88, 1.1, 14);
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.5 });
    const lantern = new THREE.Mesh(lanternGeom, lanternMat);
    lantern.position.y = 8.95;
    const beaconPivot = new THREE.Group();
    beaconPivot.position.y = 8.95;
    const beamGeom = new THREE.ConeGeometry(1.0, 4.8, 12, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.25, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(beamGeom, beamMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.x = 2.4;
    beaconPivot.add(beam);
    centerGroup.add(basin, pier, tower, lantern, beaconPivot);
    animatedObjects.push(beaconPivot);
    disposables.push(basinGeom, pierGeom, towerGeom, lanternGeom, lanternMat, beamGeom, beamMat);
  } else {
    // Tartus: Full Arwad Island Sea Fortress Complex + Moat + Watchtower + Anchored Boat
    const poolGeom = new THREE.CylinderGeometry(4.8, 5.2, 0.55, 20);
    const pool = new THREE.Mesh(poolGeom, waterMat);
    pool.position.y = 0.28;
    const castleGeom = new THREE.BoxGeometry(4.8, 3.4, 4.2);
    const castle = new THREE.Mesh(castleGeom, stoneMat);
    castle.position.y = 2.1;
    castle.castShadow = true;
    const turretGeom = new THREE.CylinderGeometry(0.92, 1.05, 5.4, 12);
    const turret = new THREE.Mesh(turretGeom, accentMat);
    turret.position.set(-1.5, 3.1, 1.1);
    const boatGeom = new THREE.BoxGeometry(1.8, 0.48, 0.78);
    const boat = new THREE.Mesh(boatGeom, woodMat);
    boat.position.set(2.9, 0.65, 1.5);
    centerGroup.add(pool, castle, turret, boat);
    disposables.push(poolGeom, castleGeom, turretGeom, boatGeom);
  }
}

/**
 * Shared-geometry composite moving cars & bicycles for silky-smooth 60 FPS street life
 */
function buildAnimatedCityTraffic(
  group: THREE.Group,
  maxPlotExtent: number,
  disposables: { dispose: () => void }[],
): {
  actors: MovingLoopActor[];
  birds: THREE.Group[];
  boats: THREE.Group[];
} {
  const actors: MovingLoopActor[] = [];
  const birds: THREE.Group[] = [];
  const boats: THREE.Group[] = [];

  // Shared car geometries
  const carChassisGeom = new THREE.BoxGeometry(1.72, 0.68, 3.4);
  const carCabinGeom = new THREE.BoxGeometry(1.44, 0.56, 1.75);
  const carGlassGeom = new THREE.BoxGeometry(1.36, 0.44, 1.82);
  const carWheelGeom = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
  const lightGeom = new THREE.BoxGeometry(0.28, 0.16, 0.08);

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.15, metalness: 0.35 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 1.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.9 });
  const carPalette = [0xf59e0b, 0xf8fafc, 0x1e293b, 0x0284c7, 0xb91c1c, 0x059669];
  const carMats = carPalette.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.4 }));
  disposables.push(carChassisGeom, carCabinGeom, carGlassGeom, carWheelGeom, lightGeom, tireMat, glassMat, headMat, tailMat, ...carMats);

  const createCar = (matIdx: number, isVan: boolean): { mesh: THREE.Group; wheels: THREE.Object3D[] } => {
    const cg = new THREE.Group();
    const bodyMat = carMats[matIdx % carMats.length];
    const chassis = new THREE.Mesh(carChassisGeom, bodyMat);
    chassis.position.y = 0.62;
    chassis.castShadow = true;
    cg.add(chassis);

    const cabin = new THREE.Mesh(carCabinGeom, bodyMat);
    cabin.position.set(0, isVan ? 1.18 : 1.16, isVan ? 0.15 : -0.1);
    cabin.scale.set(isVan ? 1.12 : 1, isVan ? 1.2 : 1, isVan ? 1.55 : 1);
    cabin.castShadow = true;
    cg.add(cabin);

    const glass = new THREE.Mesh(carGlassGeom, glassMat);
    glass.position.copy(cabin.position);
    cg.add(glass);

    const h1 = new THREE.Mesh(lightGeom, headMat);
    h1.position.set(-0.55, 0.62, 1.71);
    const h2 = new THREE.Mesh(lightGeom, headMat);
    h2.position.set(0.55, 0.62, 1.71);
    const t1 = new THREE.Mesh(lightGeom, tailMat);
    t1.position.set(-0.55, 0.62, -1.71);
    const t2 = new THREE.Mesh(lightGeom, tailMat);
    t2.position.set(0.55, 0.62, -1.71);
    cg.add(h1, h2, t1, t2);

    const wheels: THREE.Object3D[] = [];
    [
      [-0.86, 1.05],
      [0.86, 1.05],
      [-0.86, -1.05],
      [0.86, -1.05],
    ].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(carWheelGeom, tireMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.32, wz);
      cg.add(w);
      wheels.push(w);
    });
    return { mesh: cg, wheels };
  };

  // Shared bicycle / scooter geometries
  const bikeWheelGeom = new THREE.TorusGeometry(0.32, 0.06, 6, 14);
  const bikeFrameGeom = new THREE.BoxGeometry(0.1, 0.36, 0.95);
  const bikeBarGeom = new THREE.BoxGeometry(0.58, 0.07, 0.08);
  const riderTorsoGeom = new THREE.BoxGeometry(0.36, 0.54, 0.24);
  const riderHeadGeom = new THREE.SphereGeometry(0.17, 10, 8);
  const bikeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.6 });
  const riderMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.7 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.75 });
  disposables.push(bikeWheelGeom, bikeFrameGeom, bikeBarGeom, riderTorsoGeom, riderHeadGeom, bikeMat, riderMat, skinMat);

  const createBikeWithRider = (): { mesh: THREE.Group; wheels: THREE.Object3D[] } => {
    const bg = new THREE.Group();
    const wFront = new THREE.Mesh(bikeWheelGeom, tireMat);
    wFront.rotation.y = Math.PI / 2;
    wFront.position.set(0, 0.34, 0.52);
    const wBack = new THREE.Mesh(bikeWheelGeom, tireMat);
    wBack.rotation.y = Math.PI / 2;
    wBack.position.set(0, 0.34, -0.52);

    const frame = new THREE.Mesh(bikeFrameGeom, bikeMat);
    frame.position.set(0, 0.62, 0);
    const bar = new THREE.Mesh(bikeBarGeom, tireMat);
    bar.position.set(0, 0.95, 0.45);
    const torso = new THREE.Mesh(riderTorsoGeom, riderMat);
    torso.position.set(0, 1.12, -0.05);
    torso.rotation.x = 0.25;
    const head = new THREE.Mesh(riderHeadGeom, skinMat);
    head.position.set(0, 1.54, 0.04);
    bg.add(wFront, wBack, frame, bar, torso, head);
    return { mesh: bg, wheels: [wFront, wBack] };
  };

  // 5 cars circling Inner Plaza Boulevard (±27.2m outer lane) + 4 cars on Outer District Ring (±60m)
  for (let i = 0; i < 5; i++) {
    const isVan = i === 3;
    const { mesh, wheels } = createCar(i, isVan);
    group.add(mesh);
    const halfSpan = 27.3;
    actors.push({
      mesh,
      wheels,
      halfSpan,
      perimeter: halfSpan * 8,
      progress: i / 5,
      speed: 7.5 + (i % 2) * 1.8,
      direction: 1,
      halfW: 0.92,
      halfL: isVan ? 1.95 : 1.75,
    });
  }
  for (let i = 0; i < 4; i++) {
    const isVan = i === 1;
    const { mesh, wheels } = createCar(i + 2, isVan);
    group.add(mesh);
    const halfSpan = 60.0;
    actors.push({
      mesh,
      wheels,
      halfSpan,
      perimeter: halfSpan * 8,
      progress: i / 4 + 0.12,
      speed: 10.5 + (i % 2) * 2.2,
      direction: -1,
      halfW: 0.92,
      halfL: isVan ? 1.95 : 1.75,
    });
  }

  for (let ringRoad = 90; maxPlotExtent >= ringRoad - 12 && ringRoad <= 150; ringRoad += 30) {
    for (let i = 0; i < 3; i++) {
      const isVan = i === 2;
      const { mesh, wheels } = createCar(i + ringRoad, isVan);
      group.add(mesh);
      actors.push({
        mesh,
        wheels,
        halfSpan: ringRoad,
        perimeter: ringRoad * 8,
        progress: (i + 0.3) / 3,
        speed: 11.2 + (i % 2) * 2.0,
        direction: ringRoad % 60 === 0 ? -1 : 1,
        halfW: 0.92,
        halfL: isVan ? 1.95 : 1.75,
      });
    }
  }

  // 6 Bicycles cruising cleanly along the inner plaza bike lane (±23.4m)
  for (let i = 0; i < 6; i++) {
    const { mesh, wheels } = createBikeWithRider();
    group.add(mesh);
    const halfSpan = 23.4;
    actors.push({
      mesh,
      wheels,
      halfSpan,
      perimeter: halfSpan * 8,
      progress: i / 6,
      speed: 4.8 + (i % 2) * 1.1,
      direction: i % 2 === 0 ? 1 : -1,
      halfW: 0.42,
      halfL: 0.78,
    });
  }

  // Gentle circling skyline birds high above the plaza
  const wingGeom = new THREE.BoxGeometry(0.9, 0.06, 0.28);
  const birdMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  disposables.push(wingGeom, birdMat);
  for (let i = 0; i < 5; i++) {
    const bird = new THREE.Group();
    const lw = new THREE.Mesh(wingGeom, birdMat);
    lw.position.x = -0.4;
    lw.rotation.z = 0.25;
    const rw = new THREE.Mesh(wingGeom, birdMat);
    rw.position.x = 0.4;
    rw.rotation.z = -0.25;
    bird.add(lw, rw);
    bird.position.set(0, 18 + (i % 3) * 2.5, 0);
    group.add(bird);
    birds.push(bird);
  }

  return { actors, birds, boats };
}

function positionOnSquareLoop(actor: MovingLoopActor) {
  const s = actor.halfSpan;
  const sideLen = s * 2;
  const dist = ((actor.progress % 1) + 1) % 1 * actor.perimeter;
  const seg = Math.floor(dist / sideLen);
  const rem = dist - seg * sideLen;

  let x = 0;
  let z = 0;
  let rotY = 0;

  if (seg === 0) {
    // North edge: left -> right (+X)
    x = -s + rem;
    z = -s;
    rotY = actor.direction === 1 ? Math.PI / 2 : -Math.PI / 2;
  } else if (seg === 1) {
    // East edge: top -> bottom (+Z)
    x = s;
    z = -s + rem;
    rotY = actor.direction === 1 ? 0 : Math.PI;
  } else if (seg === 2) {
    // South edge: right -> left (-X)
    x = s - rem;
    z = s;
    rotY = actor.direction === 1 ? -Math.PI / 2 : Math.PI / 2;
  } else {
    // West edge: bottom -> top (-Z)
    x = -s;
    z = s - rem;
    rotY = actor.direction === 1 ? Math.PI : 0;
  }

  actor.mesh.position.set(x, 0.05, z);
  actor.mesh.rotation.y = rotY;
}

export function buildNeighborhoodScene(
  govId: GovernorateId,
  neighborhoodId: string,
  houses: HouseRecord[],
  businesses: BusinessRecord[],
  timeOfDay: TimeOfDay,
  maxAnisotropy: number,
): NeighborhoodHandle {
  const gov = getGovernorateById(govId);
  const neighborhood = getNeighborhoodById(govId, neighborhoodId);

  const group = new THREE.Group();
  const raycastTargets: THREE.Object3D[] = [];
  const animatedObjects: THREE.Object3D[] = [];
  const nightLights: THREE.PointLight[] = [];
  const windowMaterials: THREE.MeshStandardMaterial[] = [];
  const plotPositions = new Map<string, THREE.Vector3>();
  const plotTransforms = new Map<string, { pos: THREE.Vector3; rotY: number }>();
  const plotMeta: NeighborhoodPlotMeta[] = [];
  const disposables: { dispose: () => void }[] = [];

  const ablaqTex = createAblaqStoneTexture('#efe2cc', '#383430', maxAnisotropy);
  const roadTex = createRoadTexture(maxAnisotropy);
  roadTex.repeat.set(1, 22);
  const plazaTex = createPlazaTileTexture(maxAnisotropy);
  const contactTex = createContactShadowTexture();
  const waterTex = createWaterTexture(maxAnisotropy);
  disposables.push(ablaqTex, roadTex, plazaTex, contactTex, waterTex);

  const isNight = timeOfDay === 'night';
  const windowMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0xffd57a : 0x6ba5d6,
    emissive: isNight ? 0xffa726 : 0x1e3a5f,
    emissiveIntensity: isNight ? 1.5 : 0.2,
    roughness: 0.25,
    metalness: 0.3,
  });
  windowMaterials.push(windowMat);
  disposables.push(windowMat);

  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: 0x2299d4,
    roughness: 0.15,
    metalness: 0.22,
  });
  disposables.push(waterMat);

  const hoodHouses = houses.filter(
    (h) => h.governorateId === govId && h.neighborhoodId === neighborhoodId,
  );
  const hoodBusinesses = businesses.filter(
    (b) => b.governorateId === govId && b.neighborhoodId === neighborhoodId,
  );

  // Assign plots upfront so we know exact city bounds before laying down ground & outer road rings
  const usedPlots = new Set<number>();
  const assignPlot = (preferred: number): number => {
    let p = preferred;
    while (usedPlots.has(p)) p++;
    usedPlots.add(p);
    return p;
  };

  const assignedBusinesses = hoodBusinesses.map((biz, idx) => {
    const plot = assignPlot(biz.plotIndex ?? idx * 5 + 2);
    const slot = getPlotTransform(plot);
    return { biz, plot, x: slot.x, z: slot.z, rotY: slot.rotY, hubIndex: slot.hubIndex };
  });

  const assignedHouses = hoodHouses.map((house, idx) => {
    const plot = assignPlot(house.plotIndex ?? idx);
    const slot = getPlotTransform(plot);
    return { house, plot, x: slot.x, z: slot.z, rotY: slot.rotY, hubIndex: slot.hubIndex };
  });

  // Activate a Community Mini-Mall Hub around every populated house cluster!
  const activeHubIndices = new Set<number>();
  assignedHouses.forEach((h) => activeHubIndices.add(h.hubIndex));
  assignedBusinesses.forEach((b) => activeHubIndices.add(b.hubIndex));
  const activeHubs = Array.from(activeHubIndices)
    .map((idx) => CLUSTER_HUBS_CACHE[idx])
    .filter((hub): hub is ClusterHubSlot => Boolean(hub));

  let maxPlotExtent = 55;
  assignedBusinesses.forEach(({ x, z }) => {
    maxPlotExtent = Math.max(maxPlotExtent, Math.abs(x), Math.abs(z));
  });
  assignedHouses.forEach(({ x, z }) => {
    maxPlotExtent = Math.max(maxPlotExtent, Math.abs(x), Math.abs(z));
  });

  const cityEdge = Math.max(76, maxPlotExtent + 18);
  const groundSpan = Math.max(380, cityEdge * 2 + 120);
  const avenueSpan = cityEdge * 2;
  const walkHalfSpan = cityEdge - 2;

  const groundColor =
    neighborhood.biome === 'coastal-corniche'
      ? 0xc8be9e
      : neighborhood.biome === 'river-oasis'
        ? 0x4b6b3e
        : 0x9b8768;
  const groundMat = new THREE.MeshStandardMaterial({ color: groundColor, roughness: 0.94, metalness: 0.02 });
  disposables.push(groundMat);

  const boats: THREE.Group[] = [];

  if (govId === 'latakia' || govId === 'tartus') {
    // Non-overlapping coastal ground (z: -cityEdge .. +groundSpan/2) + seawall + Mediterranean sea beyond coast
    const landDepth = cityEdge + groundSpan * 0.5;
    const landGeom = new THREE.PlaneGeometry(groundSpan, landDepth);
    const landMesh = new THREE.Mesh(landGeom, groundMat);
    landMesh.rotation.x = -Math.PI / 2;
    landMesh.position.set(0, 0, (groundSpan * 0.5 - cityEdge) * 0.5);
    landMesh.receiveShadow = true;
    group.add(landMesh);
    disposables.push(landGeom);

    const wallGeom = new THREE.BoxGeometry(groundSpan, 1.0, 2.0);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xded3be, roughness: 0.82, metalness: 0.04 });
    const seawall = new THREE.Mesh(wallGeom, wallMat);
    seawall.position.set(0, 0.3, -(cityEdge + 0.8));
    seawall.receiveShadow = true;
    group.add(seawall);
    disposables.push(wallGeom, wallMat);

    const seaDepth = 180;
    const seaGeom = new THREE.PlaneGeometry(groundSpan, seaDepth);
    const seaMat = new THREE.MeshStandardMaterial({ map: waterTex, color: 0x18659b, roughness: 0.22, metalness: 0.2 });
    const sea = new THREE.Mesh(seaGeom, seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -0.45, -(cityEdge + 1 + seaDepth * 0.5));
    group.add(sea);
    disposables.push(seaGeom, seaMat);

    // Animated coastal ships cleanly offshore
    const hullGeom = new THREE.BoxGeometry(5.5, 1.3, 1.9);
    const cabinGeom = new THREE.BoxGeometry(2.2, 1.2, 1.3);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.7 });
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    disposables.push(hullGeom, cabinGeom, hullMat, cabMat);
    [-35, 35].forEach((bx, idx) => {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(hullGeom, hullMat);
      hull.position.y = 0.65;
      const cab = new THREE.Mesh(cabinGeom, cabMat);
      cab.position.set(0, 1.75, 0);
      boat.add(hull, cab);
      boat.position.set(bx, -0.35, -(cityEdge + 26) - idx * 16);
      group.add(boat);
      boats.push(boat);
    });
  } else if (govId === 'hama') {
    // Non-overlapping south bank + open Orontes river channel + north bank
    const southEdge = -(cityEdge + 4);
    const northEdge = -(cityEdge + 30);
    const southDepth = Math.abs(southEdge) + groundSpan * 0.5;
    const southGeom = new THREE.PlaneGeometry(groundSpan, southDepth);
    const southMesh = new THREE.Mesh(southGeom, groundMat);
    southMesh.rotation.x = -Math.PI / 2;
    southMesh.position.set(0, 0, (groundSpan * 0.5 + southEdge) * 0.5);
    southMesh.receiveShadow = true;

    const northDepth = Math.max(80, groundSpan * 0.5 - Math.abs(northEdge));
    const northGeom = new THREE.PlaneGeometry(groundSpan, northDepth);
    const northMesh = new THREE.Mesh(northGeom, groundMat);
    northMesh.rotation.x = -Math.PI / 2;
    northMesh.position.set(0, 0, northEdge - northDepth * 0.5);
    northMesh.receiveShadow = true;

    const riverGeom = new THREE.PlaneGeometry(groundSpan, 28);
    const riverMat = new THREE.MeshStandardMaterial({ map: waterTex, color: 0x1b6fa3, roughness: 0.22, metalness: 0.2 });
    const river = new THREE.Mesh(riverGeom, riverMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, -0.38, -(cityEdge + 17));
    group.add(southMesh, northMesh, river);
    disposables.push(southGeom, northGeom, riverGeom, riverMat);
  } else {
    const groundGeom = new THREE.PlaneGeometry(groundSpan, groundSpan);
    const ground = new THREE.Mesh(groundGeom, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    group.add(ground);
    disposables.push(groundGeom);
  }

  // Grand Boulevard Road Network: Main East-West & North-South Avenues + Inner Plaza Loop + Dynamic Residential Ring Loops
  const createScaledRoadMat = (lengthMeters: number) => {
    const tex = roadTex.clone();
    tex.repeat.set(1, Math.max(4, Math.round(lengthMeters / 11)));
    tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.85,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    disposables.push(tex, mat);
    return mat;
  };

  const avenueRoadMat = createScaledRoadMat(avenueSpan);
  const ewRoadGeom = new THREE.PlaneGeometry(8.5, avenueSpan);
  const ewRoad = new THREE.Mesh(ewRoadGeom, avenueRoadMat);
  ewRoad.rotation.x = -Math.PI / 2;
  ewRoad.rotation.z = Math.PI / 2;
  ewRoad.position.y = 0.05;
  ewRoad.receiveShadow = true;
  group.add(ewRoad);

  const nsRoadGeom = new THREE.PlaneGeometry(8.5, avenueSpan);
  const nsRoad = new THREE.Mesh(nsRoadGeom, avenueRoadMat);
  nsRoad.rotation.x = -Math.PI / 2;
  nsRoad.position.y = 0.08;
  nsRoad.receiveShadow = true;
  group.add(nsRoad);
  disposables.push(ewRoadGeom, nsRoadGeom);

  const activeRingRadii: number[] = [25.8, 60.0];
  const addLoopRoads = (halfSpan: number, roadWidth: number, lengthSpan: number, yBase: number) => {
    const loopMat = createScaledRoadMat(lengthSpan);
    const hGeom = new THREE.PlaneGeometry(roadWidth, lengthSpan);
    disposables.push(hGeom);
    [-halfSpan, halfSpan].forEach((offset, idx) => {
      const ewSeg = new THREE.Mesh(hGeom, loopMat);
      ewSeg.rotation.x = -Math.PI / 2;
      ewSeg.rotation.z = Math.PI / 2;
      ewSeg.position.set(0, yBase + idx * 0.012, offset);
      ewSeg.receiveShadow = true;

      const nsSeg = new THREE.Mesh(hGeom, loopMat);
      nsSeg.rotation.x = -Math.PI / 2;
      nsSeg.position.set(offset, yBase + 0.03 + idx * 0.012, 0);
      nsSeg.receiveShadow = true;
      group.add(ewSeg, nsSeg);
    });
  };

  addLoopRoads(25.8, 7.6, 59.2, 0.11); // Inner Plaza Ring Road
  addLoopRoads(60.0, 7.6, 127.6, 0.11); // First Outer District Ring Road
  for (let ringRoad = 90; maxPlotExtent >= ringRoad - 12; ringRoad += 30) {
    activeRingRadii.push(ringRoad);
    addLoopRoads(ringRoad, 7.6, ringRoad * 2 + 7.6, 0.11);
  }

  // HUGE Grand Civic District in the Center (Mosque + Pool + Governorate Monument + Heritage Pavilion + Bazaar)
  addGovernorateCenterLandmark(
    govId,
    gov.accentColor,
    ablaqTex,
    plazaTex,
    waterMat,
    group,
    animatedObjects,
    disposables,
  );

  // Moving Cars, Bicycles & Circling Birds
  const traffic = buildAnimatedCityTraffic(group, maxPlotExtent, disposables);
  boats.forEach((b) => traffic.boats.push(b));

  // Olive / Cypress / Palm Trees along avenues & outer ring (strictly off roads, plaza, coast & building plots)
  const trunkGeom = new THREE.CylinderGeometry(0.22, 0.3, 2.2, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.9 });
  const crownGeom = new THREE.IcosahedronGeometry(1.5, 1);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x4d7c3f, roughness: 0.85 });

  const isSafeTreeSpot = (tx: number, tz: number) => {
    if (Math.abs(tx) > cityEdge - 3 || Math.abs(tz) > cityEdge - 3) return false;
    if (Math.abs(tx) < 23 && Math.abs(tz) < 23) return false;
    if (Math.abs(tx) < 5.6 || Math.abs(tz) < 5.6) return false;
    for (let rIdx = 0; rIdx < activeRingRadii.length; rIdx++) {
      const r = activeRingRadii[rIdx];
      if (Math.abs(Math.abs(tx) - r) < 5.2 || Math.abs(Math.abs(tz) - r) < 5.2) return false;
    }
    for (let i = 0; i < assignedHouses.length; i++) {
      const h = assignedHouses[i];
      if (Math.abs(tx - h.x) < 4.5 && Math.abs(tz - h.z) < 4.5) return false;
    }
    for (let i = 0; i < assignedBusinesses.length; i++) {
      const b = assignedBusinesses[i];
      if (Math.abs(tx - b.x) < 5.2 && Math.abs(tz - b.z) < 5.2) return false;
    }
    for (let i = 0; i < activeHubs.length; i++) {
      const hub = activeHubs[i];
      if (Math.abs(tx - hub.x) < 6.8 && Math.abs(tz - hub.z) < 5.2) return false;
    }
    return true;
  };

  const treeSpots: [number, number][] = [];
  const tryAddTree = (tx: number, tz: number) => {
    if (isSafeTreeSpot(tx, tz)) treeSpots.push([tx, tz]);
  };

  const treeLimit = Math.max(72, Math.floor((cityEdge - 4) / 14) * 14);
  for (let i = -treeLimit; i <= treeLimit; i += 14) {
    if (Math.abs(i) < 31) continue;
    tryAddTree(i, -6.4);
    tryAddTree(i, 6.4);
    tryAddTree(-6.4, i);
    tryAddTree(6.4, i);
  }
  [-31.2, 31.2].forEach((p) => {
    [-19, -8.5, 8.5, 19].forEach((s) => {
      tryAddTree(s, p);
      tryAddTree(p, s);
    });
  });
  for (let a = 0; a < 32; a++) {
    const ang = (a / 32) * Math.PI * 2;
    const r = cityEdge - 5.5 - (a % 2) * 3.0;
    tryAddTree(Math.cos(ang) * r, Math.sin(ang) * r);
  }

  const trunks = new THREE.InstancedMesh(trunkGeom, trunkMat, Math.max(1, treeSpots.length));
  const crowns = new THREE.InstancedMesh(crownGeom, crownMat, Math.max(1, treeSpots.length));
  trunks.count = treeSpots.length;
  crowns.count = treeSpots.length;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  treeSpots.forEach(([tx, tz], idx) => {
    const scale = 0.85 + (idx % 4) * 0.12;
    dummy.position.set(tx, 1.1 * scale, tz);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.y = idx * 0.7;
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tx, 2.7 * scale, tz);
    dummy.scale.set(scale, scale * 1.15, scale);
    dummy.updateMatrix();
    crowns.setMatrixAt(idx, dummy.matrix);

    color.setHSL(0.28 + (idx % 3) * 0.02, 0.36, 0.32 + (idx % 4) * 0.04);
    crowns.setColorAt(idx, color);
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  group.add(trunks, crowns);
  disposables.push(trunkGeom, trunkMat, crownGeom, crownMat);

  // Street lamps around Grand Plaza & Avenues
  const lampPoleGeom = new THREE.CylinderGeometry(0.08, 0.12, 4.2, 8);
  const lampBulbGeom = new THREE.SphereGeometry(0.28, 10, 8);
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.4, metalness: 0.8 });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: isNight ? 2.2 : 0.15,
    roughness: 0.2,
  });
  const lampCoords: [number, number][] = [
    [-20.5, -20.5], [20.5, -20.5], [-20.5, 20.5], [20.5, 20.5],
    [-20.5, 0], [20.5, 0], [0, -20.5], [0, 20.5],
    [-31, -5.5], [31, -5.5], [-31, 5.5], [31, 5.5],
  ];
  lampCoords.forEach(([lx, lz], i) => {
    const pole = new THREE.Mesh(lampPoleGeom, lampPoleMat);
    pole.position.set(lx, 2.1, lz);
    const bulb = new THREE.Mesh(lampBulbGeom, lampBulbMat);
    bulb.position.set(lx, 4.35, lz);
    group.add(pole, bulb);
    if (i < 4) {
      const pl = new THREE.PointLight(0xffb74d, isNight ? 22 : 0, 28, 1.5);
      pl.position.set(lx, 4.2, lz);
      group.add(pl);
      nightLights.push(pl);
    }
  });
  disposables.push(lampPoleGeom, lampBulbGeom, lampPoleMat, lampBulbMat);

  const personAssets = createShopPersonAssets(contactTex, disposables);
  const shopPeople: ShopPersonActor[] = [];
  const shopBeacons: THREE.Object3D[] = [];

  assignedBusinesses.forEach(({ biz, x, z, rotY }, idx) => {
    const model = buildBusinessGroup(
      biz,
      contactTex,
      windowMat,
      maxAnisotropy,
      personAssets,
      shopPeople,
      shopBeacons,
      idx,
      disposables,
    );
    model.position.set(x, 0, z);
    model.rotation.y = rotY;
    group.add(model);
    const posVec = new THREE.Vector3(x, 0, z);
    plotPositions.set(biz.id, posVec);
    plotTransforms.set(biz.id, { pos: posVec, rotY });
    plotMeta.push({ id: biz.id, kind: 'business', label: biz.name, pos: posVec, rotY });
    model.traverse((child) => {
      if (child.layers.mask === 2) raycastTargets.push(child);
    });
  });

  // Render user-built & closest 24 showcase houses with bespoke 3D signboards; GPU-instance the remaining city houses!
  const sortedForDetail = [...assignedHouses].sort((a, b) => {
    const aCustom = a.house.isSeed ? 1 : 0;
    const bCustom = b.house.isSeed ? 1 : 0;
    if (aCustom !== bCustom) return aCustom - bCustom;
    return a.plot - b.plot;
  });

  const detailedHouses = sortedForDetail.slice(0, 24);
  const instancedHouses = sortedForDetail.slice(24);

  detailedHouses.forEach(({ house, x, z, rotY }) => {
    const model = buildHouseGroup(house, ablaqTex, contactTex, windowMat, maxAnisotropy, disposables);
    model.position.set(x, 0, z);
    model.rotation.y = rotY;
    group.add(model);
    model.traverse((child) => {
      if (child.layers.mask === 2) raycastTargets.push(child);
    });
  });

  buildInstancedHousesBatch(
    instancedHouses,
    ablaqTex,
    contactTex,
    windowMat,
    group,
    raycastTargets,
    disposables,
  );

  buildInstancedClusterHubsBatch(
    activeHubs,
    ablaqTex,
    contactTex,
    windowMat,
    group,
    disposables,
  );

  assignedHouses.forEach(({ house, x, z, rotY }) => {
    const posVec = new THREE.Vector3(x, 0, z);
    plotPositions.set(house.id, posVec);
    plotTransforms.set(house.id, { pos: posVec, rotY });
    plotMeta.push({ id: house.id, kind: 'house', label: `بيت ${house.instagramHandle}`, pos: posVec, rotY });
  });

  // Solid Collision World (Buildings, Mini-Malls, Civic Plaza Landmarks, Trees, Lamps & Live Vehicles)
  const boxColliders: WorldBoxCollider[] = [];
  const circleColliders: WorldCircleCollider[] = [];

  assignedHouses.forEach(({ x, z, rotY }) => {
    const swapped = Math.abs(Math.sin(rotY)) > 0.7;
    const hx = swapped ? 2.95 : 3.25;
    const hz = swapped ? 3.25 : 2.95;
    boxColliders.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz });
  });

  assignedBusinesses.forEach(({ x, z, rotY }) => {
    const swapped = Math.abs(Math.sin(rotY)) > 0.7;
    const hx = swapped ? 3.85 : 4.35;
    const hz = swapped ? 4.35 : 3.85;
    boxColliders.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz });
  });

  activeHubs.forEach((hub) => {
    const swapped = Math.abs(Math.sin(hub.rotY)) > 0.7;
    const hx = swapped ? 3.8 : 6.1;
    const hz = swapped ? 6.1 : 3.8;
    boxColliders.push({ minX: hub.x - hx, maxX: hub.x + hx, minZ: hub.z - hz, maxZ: hub.z + hz });
  });

  // NW Grand Mosque Complex
  boxColliders.push({ minX: -20.4, maxX: -8.0, minZ: -19.5, maxZ: -8.1 });

  // NE Swimming Pool Complex (Cabana + Water Basin + Loungers)
  boxColliders.push(
    { minX: 8.8, maxX: 19.6, minZ: -19.1, maxZ: -15.8 },
    { minX: 8.6, maxX: 17.4, minZ: -15.9, maxZ: -10.1 },
    { minX: 9.8, maxX: 15.8, minZ: -10.2, maxZ: -8.4 },
    { minX: 18.1, maxX: 19.1, minZ: -13.9, maxZ: -12.1 },
  );

  // SW Heritage Pavilion + Terrace Tables + Columns
  boxColliders.push({ minX: -18.0, maxX: -10.4, minZ: 10.0, maxZ: 14.8 });
  circleColliders.push(
    { x: -16.4, z: 16.3, r: 0.72 },
    { x: -12.0, z: 16.3, r: 0.72 },
    { x: -17.6, z: 16.1, r: 0.28 },
    { x: -14.2, z: 16.1, r: 0.28 },
    { x: -10.8, z: 16.1, r: 0.28 },
  );

  // SE Garden Bazaar Fountain + Artisan Market Kiosks + Hedges
  circleColliders.push({ x: 14.2, z: 13.8, r: 2.85 });
  boxColliders.push(
    { minX: 9.35, maxX: 11.85, minZ: 9.4, maxZ: 11.2 },
    { minX: 16.55, maxX: 19.05, minZ: 9.4, maxZ: 11.2 },
    { minX: 16.55, maxX: 19.05, minZ: 16.4, maxZ: 18.2 },
    { minX: 9.2, maxX: 12.4, minZ: 17.2, maxZ: 18.0 },
    { minX: 9.6, maxX: 12.0, minZ: 13.45, maxZ: 14.15 },
  );

  // Governorate Central Monumental Complex (0, -0.5)
  if (govId === 'hama') {
    boxColliders.push({ minX: -7.8, maxX: 7.8, minZ: -3.4, maxZ: 2.3 });
  } else if (govId === 'aleppo') {
    circleColliders.push({ x: 0, z: -0.5, r: 7.2 });
    boxColliders.push({ minX: -1.15, maxX: 1.15, minZ: 2.0, maxZ: 7.4 });
  } else if (govId === 'damascus') {
    circleColliders.push({ x: 0, z: -0.5, r: 5.05 });
  } else if (govId === 'homs') {
    circleColliders.push({ x: 0, z: -0.5, r: 4.95 });
  } else if (govId === 'rif-dimashq') {
    circleColliders.push({ x: 0, z: -0.5, r: 6.1 });
  } else if (govId === 'idlib') {
    boxColliders.push({ minX: -4.0, maxX: 4.0, minZ: -4.4, maxZ: 1.4 });
  } else if (govId === 'latakia') {
    circleColliders.push({ x: 0, z: -0.5, r: 4.85 });
  } else {
    circleColliders.push({ x: 0, z: -0.5, r: 5.25 });
  }

  // Street Trees & Lamp Posts
  for (let i = 0; i < treeSpots.length; i++) {
    circleColliders.push({ x: treeSpots[i][0], z: treeSpots[i][1], r: 0.45 });
  }
  for (let i = 0; i < lampCoords.length; i++) {
    circleColliders.push({ x: lampCoords[i][0], z: lampCoords[i][1], r: 0.24 });
  }

  // Position all vehicles once upfront so dynamic vehicle colliders are valid on frame 0
  for (let i = 0; i < traffic.actors.length; i++) {
    positionOnSquareLoop(traffic.actors[i]);
  }
  const vehicleColliders: DynamicVehicleCollider[] = traffic.actors.map((a) => ({
    mesh: a.mesh,
    halfW: a.halfW,
    halfL: a.halfL,
  }));

  const collisions = buildCollisionWorld(boxColliders, circleColliders, vehicleColliders, 24);

  const updateAnimation = (delta: number, elapsed: number) => {
    animatedObjects.forEach((o, i) => {
      if (govId === 'hama') {
        o.rotation.z -= delta * (i === 0 ? 0.55 : 0.48);
      } else {
        o.rotation.y += delta * 0.7;
      }
    });

    for (let i = 0; i < shopBeacons.length; i++) {
      shopBeacons[i].rotation.y += delta * 1.2;
    }

    updateShopPeople(shopPeople, delta, elapsed);

    waterTex.offset.x = (waterTex.offset.x + delta * 0.04) % 1;
    waterTex.offset.y = (waterTex.offset.y + delta * 0.015) % 1;

    for (let i = 0; i < traffic.actors.length; i++) {
      const a = traffic.actors[i];
      a.progress = (a.progress + (a.direction * a.speed * delta) / a.perimeter + 1) % 1;
      positionOnSquareLoop(a);
      const wheelSpin = a.speed * delta * 2.4;
      for (let w = 0; w < a.wheels.length; w++) {
        a.wheels[w].rotation.x += wheelSpin;
      }
    }

    for (let i = 0; i < traffic.birds.length; i++) {
      const bird = traffic.birds[i];
      const ang = elapsed * (0.28 + i * 0.04) + i * 1.25;
      const rad = 16 + i * 3.8;
      bird.position.x = Math.cos(ang) * rad;
      bird.position.z = Math.sin(ang) * rad;
      bird.rotation.y = -ang;
      const flap = Math.sin(elapsed * 7 + i) * 0.35;
      if (bird.children[0]) bird.children[0].rotation.z = 0.25 + flap;
      if (bird.children[1]) bird.children[1].rotation.z = -0.25 - flap;
    }

    for (let i = 0; i < traffic.boats.length; i++) {
      const boat = traffic.boats[i];
      const dir = i % 2 === 0 ? 1 : -1;
      boat.position.x += dir * delta * 2.8;
      if (boat.position.x > 110) boat.position.x = -110;
      if (boat.position.x < -110) boat.position.x = 110;
      boat.rotation.y = dir === 1 ? 0 : Math.PI;
      boat.position.y = -0.35 + Math.sin(elapsed * 1.8 + i) * 0.1;
    }
  };

  return {
    group,
    raycastTargets,
    animatedObjects,
    nightLights,
    windowMaterials,
    plotPositions,
    plotTransforms,
    plotMeta,
    walkHalfSpan,
    collisions,
    updateAnimation,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

function addPottedPlant(
  group: THREE.Group,
  x: number,
  z: number,
  potMat: THREE.Material,
  leafMat: THREE.Material,
  disposables: { dispose: () => void }[],
) {
  const potGeom = new THREE.CylinderGeometry(0.42, 0.3, 0.65, 10);
  const pot = new THREE.Mesh(potGeom, potMat);
  pot.position.set(x, 0.325, z);
  const stemGeom = new THREE.CylinderGeometry(0.06, 0.08, 0.8, 6);
  const stem = new THREE.Mesh(stemGeom, potMat);
  stem.position.set(x, 0.9, z);
  const foliageGeom = new THREE.IcosahedronGeometry(0.55, 1);
  const foliage = new THREE.Mesh(foliageGeom, leafMat);
  foliage.position.set(x, 1.45, z);
  group.add(pot, stem, foliage);
  disposables.push(potGeom, stemGeom, foliageGeom);
}

export function buildInteriorScene(
  entity:
    | { kind: 'house'; data: HouseRecord }
    | { kind: 'business'; data: BusinessRecord },
  maxAnisotropy: number,
): InteriorHandle {
  const group = new THREE.Group();
  const animatedObjects: THREE.Object3D[] = [];
  const disposables: { dispose: () => void }[] = [];

  const marbleTex = createMarbleTileTexture(maxAnisotropy);
  marbleTex.repeat.set(5, 4);
  const ablaqTex = createAblaqStoneTexture('#efe2cc', '#383430', maxAnisotropy);
  ablaqTex.repeat.set(4, 2);
  const accentColor = entity.data.accentColor || '#e2a84b';
  const rugTex = createRugTexture(accentColor, maxAnisotropy);
  disposables.push(marbleTex, ablaqTex, rugTex);

  // Spacious Syrian interior hall (18m x 14m x 5.4m)
  const floorGeom = new THREE.PlaneGeometry(18, 14);
  const floorMat = new THREE.MeshStandardMaterial({ map: marbleTex, roughness: 0.35, metalness: 0.08 });
  const floor = new THREE.Mesh(floorGeom, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  disposables.push(floorGeom, floorMat);

  const wallMat = new THREE.MeshStandardMaterial({ map: ablaqTex, roughness: 0.82, metalness: 0.04 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.8, metalness: 0.05 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.35, metalness: 0.45 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3820, roughness: 0.78 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x3a2212, roughness: 0.8 });
  const fabricMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.88 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.82 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0x9a4b2a, roughness: 0.75 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3d7a3c, roughness: 0.84 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.85 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.1 });
  disposables.push(wallMat, ceilingMat, accentMat, woodMat, darkWoodMat, fabricMat, cushionMat, potMat, leafMat, brassMat, ceramicMat);

  const makeWall = (w: number, h: number, x: number, y: number, z: number, ry = 0) => {
    const geom = new THREE.BoxGeometry(w, h, 0.35);
    const m = new THREE.Mesh(geom, wallMat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    group.add(m);
    disposables.push(geom);
  };

  makeWall(18, 5.4, 0, 2.7, -7);
  if (entity.kind === 'business') {
    // Open glass-framed front shop entrance at z = +7 so visitors walk in and out visibly
    makeWall(7.4, 5.4, -5.3, 2.7, 7);
    makeWall(7.4, 5.4, 5.3, 2.7, 7);
    makeWall(3.2, 1.7, 0, 4.55, 7);
  } else {
    makeWall(18, 5.4, 0, 2.7, 7);
  }
  makeWall(14, 5.4, -9, 2.7, 0, Math.PI / 2);
  makeWall(14, 5.4, 9, 2.7, 0, Math.PI / 2);

  const ceilGeom = new THREE.PlaneGeometry(18, 14);
  const ceil = new THREE.Mesh(ceilGeom, ceilingMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 5.4;
  group.add(ceil);
  disposables.push(ceilGeom);

  // Hanging Brass Syrian Lantern in center
  const chainGeom = new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6);
  const chain = new THREE.Mesh(chainGeom, brassMat);
  chain.position.set(0, 4.65, 0);
  const lanternGeom = new THREE.OctahedronGeometry(0.55, 0);
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const lantern = new THREE.Mesh(lanternGeom, lanternMat);
  lantern.position.set(0, 3.65, 0);
  group.add(chain, lantern);
  animatedObjects.push(lantern);
  disposables.push(chainGeom, lanternGeom, lanternMat);

  const warmLight = new THREE.PointLight(0xffd27d, 28, 24, 1.4);
  warmLight.position.set(0, 3.6, 0);
  group.add(warmLight);

  if (entity.kind === 'house') {
    const house = entity.data;
    const gov = getGovernorateById(house.governorateId);
    const hood = getNeighborhoodById(house.governorateId, house.neighborhoodId);

    const rugGeom = new THREE.PlaneGeometry(10.5, 8.0);
    const rugMat = new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92 });
    const rug = new THREE.Mesh(rugGeom, rugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.02, 0);
    group.add(rug);
    disposables.push(rugGeom, rugMat);

    const basinGeom = new THREE.CylinderGeometry(1.45, 1.6, 0.55, 8);
    const basin = new THREE.Mesh(basinGeom, accentMat);
    basin.position.set(0, 0.275, 0);
    const waterGeom = new THREE.CylinderGeometry(1.22, 1.22, 0.58, 8);
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.2 });
    const water = new THREE.Mesh(waterGeom, waterMat);
    water.position.set(0, 0.29, 0);
    group.add(basin, water);
    disposables.push(basinGeom, waterGeom, waterMat);

    const sofaGeom = new THREE.BoxGeometry(5.8, 0.65, 1.35);
    const backRestGeom = new THREE.BoxGeometry(5.8, 0.6, 0.25);
    const cushionGeom = new THREE.BoxGeometry(0.65, 0.45, 0.28);
    disposables.push(sofaGeom, backRestGeom, cushionGeom);

    [-7.7, 7.7].forEach((sx) => {
      const s = new THREE.Mesh(sofaGeom, fabricMat);
      s.position.set(sx, 0.325, 0);
      s.rotation.y = Math.PI / 2;
      const b = new THREE.Mesh(backRestGeom, woodMat);
      b.position.set(sx + (sx < 0 ? -0.55 : 0.55), 0.8, 0);
      b.rotation.y = Math.PI / 2;
      group.add(s, b);
      [-1.8, 0, 1.8].forEach((cz) => {
        const c = new THREE.Mesh(cushionGeom, cushionMat);
        c.position.set(sx + (sx < 0 ? -0.25 : 0.25), 0.82, cz);
        c.rotation.y = Math.PI / 2;
        group.add(c);
      });
    });

    const tblGeom = new THREE.BoxGeometry(2.2, 0.48, 1.15);
    const tbl = new THREE.Mesh(tblGeom, darkWoodMat);
    tbl.position.set(-4.6, 0.24, 0);
    const trayGeom = new THREE.CylinderGeometry(0.45, 0.45, 0.05, 16);
    const tray = new THREE.Mesh(trayGeom, brassMat);
    tray.position.set(-4.6, 0.51, 0);
    const potBodyGeom = new THREE.CylinderGeometry(0.11, 0.16, 0.32, 10);
    const dallah = new THREE.Mesh(potBodyGeom, brassMat);
    dallah.position.set(-4.6, 0.68, -0.1);
    const cupGeom = new THREE.CylinderGeometry(0.06, 0.05, 0.09, 8);
    const cup1 = new THREE.Mesh(cupGeom, ceramicMat);
    cup1.position.set(-4.42, 0.57, 0.14);
    const cup2 = new THREE.Mesh(cupGeom, ceramicMat);
    cup2.position.set(-4.75, 0.57, 0.14);
    group.add(tbl, tray, dallah, cup1, cup2);
    disposables.push(tblGeom, trayGeom, potBodyGeom, cupGeom);

    const shelfBackGeom = new THREE.BoxGeometry(2.4, 2.8, 0.65);
    const shelf = new THREE.Mesh(shelfBackGeom, darkWoodMat);
    shelf.position.set(5.6, 1.4, -6.2);
    const bookGeom = new THREE.BoxGeometry(0.55, 0.38, 0.4);
    const b1 = new THREE.Mesh(bookGeom, accentMat);
    b1.position.set(5.1, 1.65, -6.05);
    const b2 = new THREE.Mesh(bookGeom, cushionMat);
    b2.position.set(6.0, 2.25, -6.05);
    group.add(shelf, b1, b2);
    disposables.push(shelfBackGeom, bookGeom);

    addPottedPlant(group, -7.8, -5.8, potMat, leafMat, disposables);
    addPottedPlant(group, 7.8, -5.8, potMat, leafMat, disposables);

    const plaqueTex = createHouseSignTexture(
      `بيت ${house.instagramHandle}`,
      `${gov.name} · حي ${hood.name}`,
      accentColor,
      maxAnisotropy,
    );
    const plaqueGeom = new THREE.PlaneGeometry(5.6, 1.85);
    const plaqueMat = new THREE.MeshBasicMaterial({ map: plaqueTex });
    const plaque = new THREE.Mesh(plaqueGeom, plaqueMat);
    plaque.position.set(-1.5, 3.05, -6.78);
    group.add(plaque);
    disposables.push(plaqueTex, plaqueGeom, plaqueMat);

    const photoTheme =
      house.governorateId === 'latakia' || house.governorateId === 'tartus'
        ? 'coast'
        : house.governorateId === 'hama'
          ? 'noria'
          : 'damascus';
    const art1Tex = createInteriorPhotoTexture(
      `ذكريات ${gov.name}`,
      house.welcomeNote || `حي ${hood.name} الجميل`,
      photoTheme,
      accentColor,
      maxAnisotropy,
    );
    const art2Tex = createInteriorPhotoTexture(
      'لوحة البيت الدمشقي',
      house.instagramHandle,
      'damascus',
      accentColor,
      maxAnisotropy,
    );
    const frameGeom = new THREE.PlaneGeometry(3.4, 2.25);
    const art1Mat = new THREE.MeshBasicMaterial({ map: art1Tex });
    const art1 = new THREE.Mesh(frameGeom, art1Mat);
    art1.position.set(-8.78, 2.95, 0);
    art1.rotation.y = Math.PI / 2;

    const art2Mat = new THREE.MeshBasicMaterial({ map: art2Tex });
    const art2 = new THREE.Mesh(frameGeom, art2Mat);
    art2.position.set(8.78, 2.95, 0);
    art2.rotation.y = -Math.PI / 2;
    group.add(art1, art2);
    disposables.push(art1Tex, art2Tex, frameGeom, art1Mat, art2Mat);
  } else {
    const biz = entity.data;
    const isFood = biz.category === 'restaurant' || biz.category === 'cafe';

    const rugGeom = new THREE.PlaneGeometry(9.0, 6.2);
    const rugMat = new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92 });
    const rug = new THREE.Mesh(rugGeom, rugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.02, 1.2);
    group.add(rug);
    disposables.push(rugGeom, rugMat);

    const counterGeom = new THREE.BoxGeometry(7.2, 1.15, 1.25);
    const counter = new THREE.Mesh(counterGeom, darkWoodMat);
    counter.position.set(0, 0.575, -4.4);
    const topGeom = new THREE.BoxGeometry(7.4, 0.14, 1.4);
    const top = new THREE.Mesh(topGeom, accentMat);
    top.position.set(0, 1.2, -4.4);
    group.add(counter, top);
    disposables.push(counterGeom, topGeom);

    const machineGeom = new THREE.BoxGeometry(1.1, 0.72, 0.7);
    const machine = new THREE.Mesh(machineGeom, brassMat);
    machine.position.set(-2.1, 1.62, -4.45);
    const register = new THREE.Mesh(machineGeom, ceramicMat);
    register.scale.set(0.65, 0.55, 0.65);
    register.position.set(2.1, 1.5, -4.4);
    group.add(machine, register);
    disposables.push(machineGeom);

    const menuTex = createMenuBoardTexture(biz.name, CATEGORY_LABELS[biz.category], accentColor, maxAnisotropy);
    const menuGeom = new THREE.PlaneGeometry(4.4, 2.2);
    const menuMat = new THREE.MeshBasicMaterial({ map: menuTex });
    const menuMesh = new THREE.Mesh(menuGeom, menuMat);
    menuMesh.position.set(4.8, 3.1, -6.76);
    group.add(menuMesh);
    disposables.push(menuTex, menuGeom, menuMat);

    const adTex = createBusinessBillboardTexture(
      biz.name,
      CATEGORY_LABELS[biz.category],
      `${biz.instagramHandle} · ${biz.whatsapp}`,
      accentColor,
      maxAnisotropy,
      biz.photoDataUrl || biz.logoDataUrl,
    );
    const adGeom = new THREE.PlaneGeometry(7.2, 2.9);
    const adMat = new THREE.MeshBasicMaterial({ map: adTex });
    const adMesh = new THREE.Mesh(adGeom, adMat);
    adMesh.position.set(-2.2, 3.2, -6.76);
    group.add(adMesh);
    disposables.push(adTex, adGeom, adMat);

    const sidePhoto1Tex = createInteriorPhotoTexture(
      biz.name,
      CATEGORY_LABELS[biz.category],
      isFood ? 'food' : biz.category === 'hotel' ? 'hotel' : 'shop',
      accentColor,
      maxAnisotropy,
      biz.photoDataUrl,
    );
    const sidePhoto2Tex = createInteriorPhotoTexture(
      biz.instagramHandle,
      biz.whatsapp,
      isFood ? 'cafe' : 'shop',
      accentColor,
      maxAnisotropy,
      biz.logoDataUrl || biz.photoDataUrl,
    );
    const sideFrameGeom = new THREE.PlaneGeometry(3.8, 2.4);
    const sMat1 = new THREE.MeshBasicMaterial({ map: sidePhoto1Tex });
    const sMesh1 = new THREE.Mesh(sideFrameGeom, sMat1);
    sMesh1.position.set(-8.78, 2.95, 0);
    sMesh1.rotation.y = Math.PI / 2;

    const sMat2 = new THREE.MeshBasicMaterial({ map: sidePhoto2Tex });
    const sMesh2 = new THREE.Mesh(sideFrameGeom, sMat2);
    sMesh2.position.set(8.78, 2.95, 0);
    sMesh2.rotation.y = -Math.PI / 2;
    group.add(sMesh1, sMesh2);
    disposables.push(sidePhoto1Tex, sidePhoto2Tex, sideFrameGeom, sMat1, sMat2);

    if (isFood) {
      const tblGeom = new THREE.CylinderGeometry(0.85, 0.85, 0.1, 16);
      const legGeom = new THREE.CylinderGeometry(0.08, 0.12, 0.8, 8);
      const chairGeom = new THREE.BoxGeometry(0.55, 0.55, 0.55);
      const plateGeom = new THREE.CylinderGeometry(0.22, 0.18, 0.04, 12);
      disposables.push(tblGeom, legGeom, chairGeom, plateGeom);

      [
        [-4.2, -0.5],
        [4.2, -0.5],
        [-4.2, 3.2],
        [4.2, 3.2],
      ].forEach(([tx, tz]) => {
        const tbl = new THREE.Mesh(tblGeom, woodMat);
        tbl.position.set(tx, 0.82, tz);
        const leg = new THREE.Mesh(legGeom, accentMat);
        leg.position.set(tx, 0.4, tz);
        const plate1 = new THREE.Mesh(plateGeom, ceramicMat);
        plate1.position.set(tx - 0.32, 0.89, tz);
        const plate2 = new THREE.Mesh(plateGeom, ceramicMat);
        plate2.position.set(tx + 0.32, 0.89, tz);
        const cLeft = new THREE.Mesh(chairGeom, fabricMat);
        cLeft.position.set(tx - 1.15, 0.28, tz);
        const cRight = new THREE.Mesh(chairGeom, fabricMat);
        cRight.position.set(tx + 1.15, 0.28, tz);
        group.add(tbl, leg, plate1, plate2, cLeft, cRight);
      });
    } else if (biz.category === 'shop') {
      const rackGeom = new THREE.BoxGeometry(1.1, 2.4, 3.4);
      const boxGeom = new THREE.BoxGeometry(0.55, 0.42, 0.65);
      disposables.push(rackGeom, boxGeom);
      [-6.8, 6.8].forEach((rx) => {
        const rack = new THREE.Mesh(rackGeom, darkWoodMat);
        rack.position.set(rx, 1.2, 0.8);
        const item1 = new THREE.Mesh(boxGeom, accentMat);
        item1.position.set(rx, 1.5, 0.2);
        const item2 = new THREE.Mesh(boxGeom, cushionMat);
        item2.position.set(rx, 1.5, 1.5);
        group.add(rack, item1, item2);
      });
      const podiumGeom = new THREE.CylinderGeometry(1.3, 1.4, 0.9, 12);
      const podium = new THREE.Mesh(podiumGeom, accentMat);
      podium.position.set(0, 0.45, 1.4);
      group.add(podium);
      disposables.push(podiumGeom);
    } else {
      const sofaGeom = new THREE.BoxGeometry(3.8, 0.72, 1.2);
      const s1 = new THREE.Mesh(sofaGeom, fabricMat);
      s1.position.set(-4.5, 0.36, 1.5);
      const s2 = new THREE.Mesh(sofaGeom, fabricMat);
      s2.position.set(4.5, 0.36, 1.5);
      group.add(s1, s2);
      disposables.push(sofaGeom);
    }

    addPottedPlant(group, -7.8, -5.8, potMat, leafMat, disposables);
    addPottedPlant(group, 7.8, -5.8, potMat, leafMat, disposables);

    // Open Glowing Entrance Portal + Swung-Open Glass Doors + Outdoor Plaza Backdrop (z = +7)
    const portalGlowMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 1.35,
      roughness: 0.25,
    });
    const doorGlassMat = new THREE.MeshStandardMaterial({
      color: 0xcbeafe,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const outSidewalkMat = new THREE.MeshStandardMaterial({ color: 0xd9cbb4, roughness: 0.9 });
    const outSkyBackdropMat = new THREE.MeshBasicMaterial({ color: 0x9bd2f5 });

    const postGeom = new THREE.BoxGeometry(0.24, 3.7, 0.45);
    const leftPost = new THREE.Mesh(postGeom, portalGlowMat);
    leftPost.position.set(-1.58, 1.85, 7);
    const rightPost = new THREE.Mesh(postGeom, portalGlowMat);
    rightPost.position.set(1.58, 1.85, 7);
    const lintelGeom = new THREE.BoxGeometry(3.4, 0.26, 0.48);
    const lintel = new THREE.Mesh(lintelGeom, portalGlowMat);
    lintel.position.set(0, 3.68, 7);

    const glassDoorGeom = new THREE.BoxGeometry(1.15, 3.35, 0.06);
    const doorLeft = new THREE.Mesh(glassDoorGeom, doorGlassMat);
    doorLeft.position.set(-1.68, 1.68, 7.45);
    doorLeft.rotation.y = -0.88;
    const doorRight = new THREE.Mesh(glassDoorGeom, doorGlassMat);
    doorRight.position.set(1.68, 1.68, 7.45);
    doorRight.rotation.y = 0.88;

    const outFloorGeom = new THREE.PlaneGeometry(12, 4.5);
    const outFloor = new THREE.Mesh(outFloorGeom, outSidewalkMat);
    outFloor.rotation.x = -Math.PI / 2;
    outFloor.position.set(0, 0.01, 9.2);
    const outSkyGeom = new THREE.PlaneGeometry(12, 5.4);
    const outSky = new THREE.Mesh(outSkyGeom, outSkyBackdropMat);
    outSky.rotation.y = Math.PI;
    outSky.position.set(0, 2.7, 10.6);

    group.add(leftPost, rightPost, lintel, doorLeft, doorRight, outFloor, outSky);
    disposables.push(
      portalGlowMat,
      doorGlassMat,
      outSidewalkMat,
      outSkyBackdropMat,
      postGeom,
      lintelGeom,
      glassDoorGeom,
      outFloorGeom,
      outSkyGeom,
    );
  }

  // Animated Interior Staff & Customers (Inside + Entering/Exiting Business)
  const interiorShopPeople: ShopPersonActor[] = [];
  if (entity.kind === 'business') {
    const biz = entity.data;
    const isFood = biz.category === 'restaurant' || biz.category === 'cafe';
    const contactTex = createContactShadowTexture();
    disposables.push(contactTex);
    const personAssets = createShopPersonAssets(contactTex, disposables);

    // 1) Staff behind the counter
    [
      { x: 0, z: -5.65, yaw: 0 },
      { x: 2.1, z: -5.65, yaw: -0.18 },
    ].forEach((st, idx) => {
      const rig = createShopPersonMesh(personAssets, idx, { isStaff: true, scale: 1.05 });
      rig.root.position.set(st.x, 0, st.z);
      rig.root.rotation.y = st.yaw;
      group.add(rig.root);
      interiorShopPeople.push({
        ...rig,
        mode: 'idle',
        phase: idx * 1.4,
        walkPhase: 0,
        baseY: 0,
        speed: 0,
        waypointIdx: 0,
        segT: 0,
        pauseTimer: 0,
      });
    });

    // 2) Inside browsers / guests
    const insideSpots = isFood
      ? [
          { x: -2.65, z: -0.5, yaw: -Math.PI / 2 },
          { x: 2.65, z: 3.2, yaw: Math.PI / 2 },
        ]
      : biz.category === 'shop'
        ? [
            { x: -5.4, z: 0.55, yaw: -Math.PI / 2 },
            { x: 5.4, z: 1.05, yaw: Math.PI / 2 },
          ]
        : [
            { x: -3.2, z: 0.4, yaw: -0.65 },
            { x: 3.2, z: 0.4, yaw: 0.65 },
          ];
    insideSpots.forEach((sp, idx) => {
      const rig = createShopPersonMesh(personAssets, idx + 2, { hasBag: idx === 1, scale: 1.05 });
      rig.root.position.set(sp.x, 0, sp.z);
      rig.root.rotation.y = sp.yaw;
      group.add(rig.root);
      interiorShopPeople.push({
        ...rig,
        mode: 'idle',
        phase: idx * 2.0 + 0.8,
        walkPhase: 0,
        baseY: 0,
        speed: 0,
        waypointIdx: 0,
        segT: 0,
        pauseTimer: 0,
      });
    });

    // 3) Shoppers actively walking in and out through the open doorway (z = 7)
    const interiorPaths: ShopWaypoint[][] = [
      [
        { x: -3.6, z: 7.9, pause: 0 },
        { x: -0.65, z: 7.5, pause: 0 },
        { x: -0.65, z: 5.6, pause: 0 },
        { x: -1.95, z: 2.4, pause: 0 },
        { x: -1.85, z: -2.55, pause: 2.6, faceYaw: Math.PI },
        { x: 1.85, z: -2.25, pause: 1.8, faceYaw: Math.PI },
        { x: 1.95, z: 2.5, pause: 0 },
        { x: 0.65, z: 5.6, pause: 0 },
        { x: 0.65, z: 7.5, pause: 0 },
        { x: 3.6, z: 7.9, pause: 0 },
      ],
      [
        { x: 3.6, z: 8.1, pause: 0 },
        { x: 0.65, z: 7.5, pause: 0 },
        { x: 0.65, z: 5.6, pause: 0 },
        { x: 2.0, z: 1.6, pause: 2.0, faceYaw: Math.PI / 2 },
        { x: 0.55, z: -2.6, pause: 2.4, faceYaw: Math.PI },
        { x: -1.95, z: -1.5, pause: 0 },
        { x: -1.9, z: 2.5, pause: 0 },
        { x: -0.65, z: 5.6, pause: 0 },
        { x: -0.65, z: 7.5, pause: 0 },
        { x: -3.6, z: 8.1, pause: 0 },
      ],
      [
        { x: -1.15, z: -2.5, pause: 2.2, faceYaw: Math.PI },
        { x: 1.9, z: 0.4, pause: 1.7, faceYaw: Math.PI / 2 },
        { x: 0.5, z: 5.5, pause: 0 },
        { x: 0.5, z: 7.6, pause: 0 },
        { x: 3.8, z: 8.2, pause: 0 },
        { x: -3.8, z: 8.2, pause: 0 },
        { x: -0.5, z: 7.6, pause: 0 },
        { x: -0.5, z: 5.5, pause: 0 },
        { x: -1.95, z: 1.4, pause: 0 },
      ],
    ];

    interiorPaths.forEach((wps, wi) => {
      const startWpIdx = (wi * 3) % wps.length;
      const startWp = wps[startWpIdx];
      const rig = createShopPersonMesh(personAssets, wi + 4, { hasBag: wi !== 0, scale: 1.05 });
      rig.root.position.set(startWp.x, 0, startWp.z);
      group.add(rig.root);
      interiorShopPeople.push({
        ...rig,
        mode: 'walker',
        phase: wi * 1.9,
        walkPhase: wi * 1.3,
        baseY: 0,
        speed: 1.75 + (wi % 2) * 0.25,
        waypoints: wps,
        waypointIdx: startWpIdx,
        segT: 0,
        pauseTimer: 0,
      });
    });
  }

  // Solid Interior Furniture Colliders (Fountains, Sofas, Tables, Counters, Display Racks & Plants)
  const innerBoxes: WorldBoxCollider[] = [];
  const innerCircles: WorldCircleCollider[] = [
    { x: -7.8, z: -5.8, r: 0.52 },
    { x: 7.8, z: -5.8, r: 0.52 },
  ];

  if (entity.kind === 'house') {
    innerCircles.push({ x: 0, z: 0, r: 1.62 });
    innerBoxes.push(
      { minX: -8.65, maxX: -6.95, minZ: -2.95, maxZ: 2.95 }, // Left Sofa
      { minX: 6.95, maxX: 8.65, minZ: -2.95, maxZ: 2.95 },   // Right Sofa
      { minX: -5.72, maxX: -3.48, minZ: -0.6, maxZ: 0.6 },   // Coffee Table
      { minX: 4.38, maxX: 6.82, minZ: -6.58, maxZ: -5.82 },  // Bookshelf
    );
  } else {
    const biz = entity.data;
    const isFood = biz.category === 'restaurant' || biz.category === 'cafe';
    innerBoxes.push({ minX: -3.72, maxX: 3.72, minZ: -5.12, maxZ: -3.68 }); // Counter

    if (isFood) {
      [
        [-4.2, -0.5],
        [4.2, -0.5],
        [-4.2, 3.2],
        [4.2, 3.2],
      ].forEach(([tx, tz]) => {
        innerBoxes.push({
          minX: tx - 1.45,
          maxX: tx + 1.45,
          minZ: tz - 0.88,
          maxZ: tz + 0.88,
        });
      });
    } else if (biz.category === 'shop') {
      innerBoxes.push(
        { minX: -7.38, maxX: -6.22, minZ: -0.92, maxZ: 2.52 },
        { minX: 6.22, maxX: 7.38, minZ: -0.92, maxZ: 2.52 },
      );
      innerCircles.push({ x: 0, z: 1.4, r: 1.42 });
    } else {
      innerBoxes.push(
        { minX: -6.42, maxX: -2.58, minZ: 0.88, maxZ: 2.12 },
        { minX: 2.58, maxX: 6.42, minZ: 0.88, maxZ: 2.12 },
      );
    }
  }

  const collisions = buildCollisionWorld(innerBoxes, innerCircles, [], 24);

  const updateAnimation = (delta: number, elapsed: number) => {
    for (let i = 0; i < animatedObjects.length; i++) {
      animatedObjects[i].rotation.y += delta * 0.6;
    }
    if (interiorShopPeople.length > 0) {
      updateShopPeople(interiorShopPeople, delta, elapsed);
    }
  };

  return {
    group,
    animatedObjects,
    collisions,
    updateAnimation,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
