import * as THREE from 'three';
import {
  GOVERNORATES,
  type BusinessRecord,
  type GovernorateDef,
  type GovernorateId,
  type HouseRecord,
} from '../data/syriaData';
import {
  createContactShadowTexture,
  createGovernorateBadgeTexture,
  createWaterTexture,
} from './proceduralTextures';

export interface SyriaMapHandle {
  group: THREE.Group;
  raycastTargets: THREE.Object3D[];
  animatedWheels: THREE.Object3D[];
  animatedBeacons: THREE.Object3D[];
  waterMesh: THREE.Mesh;
  updateAnimation: (delta: number, elapsed: number) => void;
  dispose: () => void;
}

const MAP_SCALE = 1.38;

// Stylized authentic polygon silhouette of Syria
const SYRIA_OUTLINE: [number, number][] = [
  [-12.8, -8.5],
  [-11.5, -10.8],
  [-6.8, -11.8],
  [-2.5, -12.6],
  [3.5, -12.4],
  [10.2, -12.2],
  [15.8, -11.0],
  [16.2, -8.2],
  [13.6, -4.5],
  [13.2, 0.2],
  [12.5, 3.0],
  [5.5, 6.2],
  [-2.2, 10.6],
  [-7.2, 14.2],
  [-10.4, 13.8],
  [-10.2, 10.2],
  [-9.2, 6.5],
  [-10.8, 3.2],
  [-12.4, 2.8],
  [-12.6, -1.2],
  [-13.0, -5.2],
];

interface MapHighwayMover {
  mesh: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  progress: number;
  speed: number;
  direction: 1 | -1;
}

interface MapSeaShip {
  mesh: THREE.Group;
  baseX: number;
  baseZ: number;
  zSpan: number;
  speed: number;
  phase: number;
}

const _tmpPos = new THREE.Vector3();
const _tmpTan = new THREE.Vector3();

function buildGovernorateMonument(
  gov: GovernorateDef,
  animatedWheels: THREE.Object3D[],
  animatedBeacons: THREE.Object3D[],
  disposables: { dispose: () => void }[],
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe6d6bc, roughness: 0.82, metalness: 0.05 });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x3b3c42, roughness: 0.78, metalness: 0.1 });
  const goldMat = new THREE.MeshStandardMaterial({ color: gov.accentColor, roughness: 0.28, metalness: 0.78 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.85, metalness: 0.02 });
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x2f6f3e, roughness: 0.86, metalness: 0.02 });
  const domeEmeraldMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.35, metalness: 0.42 });
  disposables.push(stoneMat, darkStoneMat, goldMat, woodMat, greenMat, domeEmeraldMat);

  const track = <T extends THREE.BufferGeometry>(geom: T): T => {
    disposables.push(geom);
    return geom;
  };

  // Grounded circular stone pedestal
  const base = new THREE.Mesh(track(new THREE.CylinderGeometry(1.75, 2.02, 0.45, 18)), darkStoneMat);
  base.position.y = 0.22;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(1.82, 0.09, 8, 28)), goldMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.45;
  g.add(ring);

  if (gov.landmarkType === 'umayyad') {
    const hall = new THREE.Mesh(track(new THREE.BoxGeometry(2.15, 1.25, 1.45)), stoneMat);
    hall.position.y = 1.08;
    hall.castShadow = true;
    g.add(hall);
    const dome = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.68, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2)),
      goldMat,
    );
    dome.position.y = 1.7;
    g.add(dome);
    const sideDome = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.36, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2)),
      domeEmeraldMat,
    );
    sideDome.position.set(-0.68, 1.7, 0.12);
    g.add(sideDome);
    const minaret = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.24, 2.55, 8)), stoneMat);
    minaret.position.set(0.85, 1.7, -0.4);
    minaret.castShadow = true;
    g.add(minaret);
    const spire = new THREE.Mesh(track(new THREE.ConeGeometry(0.22, 0.52, 8)), goldMat);
    spire.position.set(0.85, 3.15, -0.4);
    g.add(spire);
  } else if (gov.landmarkType === 'qalamoun') {
    const cliff = new THREE.Mesh(track(new THREE.ConeGeometry(1.35, 2.4, 6)), stoneMat);
    cliff.position.set(-0.25, 1.65, 0);
    cliff.castShadow = true;
    g.add(cliff);
    const terrace1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.88, 0.58, 0.76)), goldMat);
    terrace1.position.set(0.45, 0.85, 0.3);
    const terrace2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.52, 0.65)), stoneMat);
    terrace2.position.set(0.26, 1.38, 0.18);
    const pine = new THREE.Mesh(track(new THREE.ConeGeometry(0.52, 1.65, 7)), greenMat);
    pine.position.set(-0.82, 1.4, 0.52);
    g.add(terrace1, terrace2, pine);
  } else if (gov.landmarkType === 'citadel') {
    const mound = new THREE.Mesh(track(new THREE.CylinderGeometry(1.22, 1.78, 1.15, 14)), stoneMat);
    mound.position.y = 1.02;
    mound.castShadow = true;
    g.add(mound);
    const keep = new THREE.Mesh(track(new THREE.BoxGeometry(1.32, 1.05, 1.32)), darkStoneMat);
    keep.position.y = 2.1;
    keep.castShadow = true;
    g.add(keep);
    const gateTower = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 1.55, 0.52)), goldMat);
    gateTower.position.set(0, 1.78, 0.85);
    g.add(gateTower);
  } else if (gov.landmarkType === 'clocktower') {
    const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(1.3, 0.7, 1.3)), darkStoneMat);
    plinth.position.y = 0.8;
    g.add(plinth);
    const shaft = new THREE.Mesh(track(new THREE.BoxGeometry(0.78, 2.2, 0.78)), stoneMat);
    shaft.position.y = 2.25;
    shaft.castShadow = true;
    g.add(shaft);
    const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.6, 0.75, 4)), goldMat);
    cap.rotation.y = Math.PI / 4;
    cap.position.y = 3.72;
    g.add(cap);
  } else if (gov.landmarkType === 'noria') {
    const arch1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 2.05, 0.38)), stoneMat);
    arch1.position.set(-0.75, 1.48, 0);
    const arch2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 2.05, 0.38)), stoneMat);
    arch2.position.set(0.75, 1.48, 0);
    const topBeam = new THREE.Mesh(track(new THREE.BoxGeometry(2.05, 0.32, 0.42)), stoneMat);
    topBeam.position.set(0, 2.55, 0);
    g.add(arch1, arch2, topBeam);

    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, 1.68, 0.3);
    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(1.06, 0.08, 8, 24)), woodMat);
    wheelGroup.add(rim);
    const spokeGeom = track(new THREE.CylinderGeometry(0.035, 0.035, 2.12, 6));
    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(spokeGeom, woodMat);
      spoke.rotation.z = (i * Math.PI) / 6;
      wheelGroup.add(spoke);
    }
    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.16, 0.28, 12)), goldMat);
    hub.rotation.x = Math.PI / 2;
    wheelGroup.add(hub);
    g.add(wheelGroup);
    animatedWheels.push(wheelGroup);
  } else if (gov.landmarkType === 'olive-arch') {
    const col1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.22, 2.0, 8)), stoneMat);
    col1.position.set(-0.72, 1.42, 0);
    const col2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.22, 2.0, 8)), stoneMat);
    col2.position.set(0.72, 1.42, 0);
    const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(2.0, 0.36, 0.5)), stoneMat);
    lintel.position.set(0, 2.52, 0);
    const oliveCrown = new THREE.Mesh(track(new THREE.IcosahedronGeometry(0.65, 1)), greenMat);
    oliveCrown.position.set(0, 3.15, 0);
    const oliveRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.52, 0.07, 8, 18)), goldMat);
    oliveRing.position.set(0, 1.55, 0);
    g.add(col1, col2, lintel, oliveCrown, oliveRing);
  } else if (gov.landmarkType === 'lighthouse') {
    const pier = new THREE.Mesh(track(new THREE.BoxGeometry(1.85, 0.52, 1.6)), darkStoneMat);
    pier.position.y = 0.7;
    g.add(pier);
    const tower = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.55, 2.45, 14)), stoneMat);
    tower.position.y = 2.18;
    tower.castShadow = true;
    g.add(tower);
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    disposables.push(lanternMat, beamMat);

    const lantern = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.32, 0.4, 12)), lanternMat);
    lantern.position.y = 3.5;
    g.add(lantern);
    const beam = new THREE.Mesh(track(new THREE.ConeGeometry(0.42, 1.9, 12, 1, true)), beamMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.set(0.95, 3.5, 0);
    const beaconPivot = new THREE.Group();
    beaconPivot.add(beam);
    g.add(beaconPivot);
    animatedBeacons.push(beaconPivot);
  } else {
    const fort = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 1.15, 1.25)), stoneMat);
    fort.position.y = 1.02;
    fort.castShadow = true;
    g.add(fort);
    const tower = new THREE.Mesh(track(new THREE.CylinderGeometry(0.36, 0.42, 1.75, 10)), goldMat);
    tower.position.set(-0.4, 1.62, 0.22);
    g.add(tower);
    const boat = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.24, 0.34)), woodMat);
    boat.position.set(1.08, 0.55, 0.55);
    g.add(boat);
  }

  g.scale.setScalar(1.12);
  return g;
}

export function buildSyriaMapScene(
  houses: HouseRecord[],
  businesses: BusinessRecord[],
  maxAnisotropy: number,
  governorateSubtitles: Partial<Record<GovernorateId, string>> = {},
  leadingGovId: GovernorateId | null = null,
  govHouseCounts: Partial<Record<GovernorateId, number>> = {},
  govBattleScores: Partial<Record<GovernorateId, number>> = {},
): SyriaMapHandle {
  const group = new THREE.Group();
  const raycastTargets: THREE.Object3D[] = [];
  const animatedWheels: THREE.Object3D[] = [];
  const animatedBeacons: THREE.Object3D[] = [];
  const highwayMovers: MapHighwayMover[] = [];
  const seaShips: MapSeaShip[] = [];
  const disposables: { dispose: () => void }[] = [];

  const contactTex = createContactShadowTexture();
  const waterTex = createWaterTexture(maxAnisotropy);
  disposables.push(contactTex, waterTex);

  // Vast Mediterranean Sea
  const seaGeom = new THREE.PlaneGeometry(280, 280, 1, 1);
  const seaMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: 0x165a8a,
    roughness: 0.25,
    metalness: 0.18,
  });
  const waterMesh = new THREE.Mesh(seaGeom, seaMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = -0.82;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);
  disposables.push(seaGeom, seaMat);

  // Surrounding regional landmass (clearly elevated above sea plane to prevent mobile depth z-fighting)
  const regionGeom = new THREE.PlaneGeometry(230, 230);
  const regionMat = new THREE.MeshStandardMaterial({
    color: 0x2a241d,
    roughness: 0.95,
    metalness: 0.02,
  });
  const regionFloor = new THREE.Mesh(regionGeom, regionMat);
  regionFloor.rotation.x = -Math.PI / 2;
  regionFloor.position.set(20, -0.32, 0);
  regionFloor.receiveShadow = true;
  group.add(regionFloor);
  disposables.push(regionGeom, regionMat);

  // Extruded 3D relief silhouette of Syria (scaled up by MAP_SCALE)
  const shape = new THREE.Shape();
  SYRIA_OUTLINE.forEach(([x, z], idx) => {
    const sx = x * MAP_SCALE;
    const sz = z * MAP_SCALE;
    if (idx === 0) shape.moveTo(sx, -sz);
    else shape.lineTo(sx, -sz);
  });
  shape.closePath();

  const syriaGeom = new THREE.ExtrudeGeometry(shape, {
    depth: 1.25,
    bevelEnabled: true,
    bevelThickness: 0.34,
    bevelSize: 0.34,
    bevelSegments: 3,
  });
  syriaGeom.rotateX(-Math.PI / 2);

  const syriaSideMat = new THREE.MeshStandardMaterial({ color: 0x7c6244, roughness: 0.85, metalness: 0.04 });
  const syriaTopMat = new THREE.MeshStandardMaterial({ color: 0xc29f6d, roughness: 0.88, metalness: 0.03 });
  const syriaMesh = new THREE.Mesh(syriaGeom, [syriaTopMat, syriaSideMat]);
  syriaMesh.position.y = -0.3;
  syriaMesh.receiveShadow = true;
  syriaMesh.castShadow = true;
  group.add(syriaMesh);
  disposables.push(syriaGeom, syriaSideMat, syriaTopMat);

  // Euphrates River curved ribbon across North-East Syria
  const euphratesCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.5 * MAP_SCALE, 1.32, -12.3 * MAP_SCALE),
    new THREE.Vector3(2.2 * MAP_SCALE, 1.32, -9.0 * MAP_SCALE),
    new THREE.Vector3(6.4 * MAP_SCALE, 1.32, -5.8 * MAP_SCALE),
    new THREE.Vector3(10.3 * MAP_SCALE, 1.32, -1.8 * MAP_SCALE),
    new THREE.Vector3(12.6 * MAP_SCALE, 1.32, 2.7 * MAP_SCALE),
  ]);
  const riverGeom = new THREE.TubeGeometry(euphratesCurve, 56, 0.38, 6, false);
  riverGeom.scale(1, 0.16, 1);
  const riverMat = new THREE.MeshStandardMaterial({
    color: 0x2b8ec9,
    roughness: 0.18,
    metalness: 0.25,
  });
  const riverMesh = new THREE.Mesh(riverGeom, riverMat);
  riverMesh.position.y = 1.13;
  group.add(riverMesh);
  disposables.push(riverGeom, riverMat);

  // Orontes River (نهر العاصي) through Homs -> Hama -> Idlib
  const orontesCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-6.4 * MAP_SCALE, 1.32, 4.4 * MAP_SCALE),
    new THREE.Vector3(-6.2 * MAP_SCALE, 1.32, 1.0 * MAP_SCALE),
    new THREE.Vector3(-6.5 * MAP_SCALE, 1.32, -2.5 * MAP_SCALE),
    new THREE.Vector3(-7.4 * MAP_SCALE, 1.32, -6.2 * MAP_SCALE),
    new THREE.Vector3(-8.4 * MAP_SCALE, 1.32, -9.5 * MAP_SCALE),
  ]);
  const orontesGeom = new THREE.TubeGeometry(orontesCurve, 40, 0.24, 6, false);
  orontesGeom.scale(1, 0.16, 1);
  const orontesMesh = new THREE.Mesh(orontesGeom, riverMat);
  orontesMesh.position.y = 1.13;
  group.add(orontesMesh);
  disposables.push(orontesGeom);

  // Mountain ridges along Qalamoun, Anti-Lebanon, Coastal Range & North
  const ridgeGeom = new THREE.ConeGeometry(1.25, 1.85, 6);
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x8d7252, roughness: 0.92, metalness: 0.02 });
  const mountainCoords: [number, number, number][] = [
    [-10.6, -7.2, 1.15],
    [-10.9, -4.5, 1.05],
    [-10.4, -1.6, 0.95],
    [-9.8, 5.2, 1.28],
    [-9.4, 8.2, 1.35],
    [-8.8, 10.4, 1.15],
    [-1.2, 9.8, 0.9],
    [0.2, 8.8, 0.95],
    [-8.4, -9.2, 1.05],
    [-5.8, -10.8, 1.0],
    [-3.8, 4.5, 0.85],
    [1.8, 2.5, 0.9],
  ];
  const mountains = new THREE.InstancedMesh(ridgeGeom, ridgeMat, mountainCoords.length);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  mountainCoords.forEach(([mx, mz, ms], i) => {
    dummy.position.set(mx * MAP_SCALE, 1.24 + 0.65 * ms, mz * MAP_SCALE);
    dummy.scale.set(ms, ms, ms);
    dummy.rotation.y = i * 0.9;
    dummy.updateMatrix();
    mountains.setMatrixAt(i, dummy.matrix);
    c.setHSL(0.09, 0.24, 0.42 + (i % 3) * 0.05);
    mountains.setColorAt(i, c);
  });
  mountains.instanceMatrix.needsUpdate = true;
  if (mountains.instanceColor) mountains.instanceColor.needsUpdate = true;
  mountains.computeBoundingSphere();
  group.add(mountains);
  disposables.push(ridgeGeom, ridgeMat);

  // Instanced regional olive/cedar/palm clusters across Syria's fertile valleys & governorates
  const treeCoords: [number, number, number][] = [
    [-8.8, 8.2, 1.0], [-7.5, 8.8, 0.9], [-6.2, 9.8, 1.1],
    [-9.2, 1.2, 0.95], [-10.0, -3.5, 1.15], [-9.6, -6.5, 1.05],
    [-7.8, -6.4, 0.95], [-5.2, -7.2, 0.9], [-4.8, -2.5, 0.95],
    [-5.0, 1.4, 1.0], [-2.5, -9.8, 0.9], [0.5, -9.2, 0.85],
    [4.2, -6.8, 0.8], [8.2, -3.0, 0.85], [11.0, 1.2, 0.85],
  ];
  const mapTreeCrownGeom = new THREE.ConeGeometry(0.42, 1.15, 7);
  const mapTreeMat = new THREE.MeshStandardMaterial({ color: 0x2f6e3f, roughness: 0.86, metalness: 0.02 });
  const mapTrees = new THREE.InstancedMesh(mapTreeCrownGeom, mapTreeMat, treeCoords.length);
  treeCoords.forEach(([tx, tz, ts], i) => {
    dummy.position.set(tx * MAP_SCALE, 1.3 + 0.55 * ts, tz * MAP_SCALE);
    dummy.scale.setScalar(ts);
    dummy.rotation.y = i * 0.7;
    dummy.updateMatrix();
    mapTrees.setMatrixAt(i, dummy.matrix);
  });
  mapTrees.instanceMatrix.needsUpdate = true;
  mapTrees.computeBoundingSphere();
  group.add(mapTrees);
  disposables.push(mapTreeCrownGeom, mapTreeMat);

  // Highway network connecting the 8 governorates + animated highway vehicles
  const highwayMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.88, metalness: 0.06 });
  const highwayStripeMat = new THREE.MeshStandardMaterial({ color: 0xf5d08a, roughness: 0.5, metalness: 0.1 });
  disposables.push(highwayMat, highwayStripeMat);

  const carBodyGeom = new THREE.BoxGeometry(0.46, 0.22, 0.82);
  const carCabGeom = new THREE.BoxGeometry(0.38, 0.16, 0.44);
  const busBodyGeom = new THREE.BoxGeometry(0.5, 0.34, 1.15);
  const carGlassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.5 });
  const highwayColors = [0xdc2626, 0xf59e0b, 0x2563eb, 0xf8fafc, 0x10b981];
  const carColorMats = highwayColors.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.38, metalness: 0.35 }));
  disposables.push(carBodyGeom, carCabGeom, busBodyGeom, carGlassMat, ...carColorMats);

  const connections: [GovernorateId, GovernorateId][] = [
    ['damascus', 'rif-dimashq'],
    ['damascus', 'homs'],
    ['homs', 'hama'],
    ['hama', 'idlib'],
    ['idlib', 'aleppo'],
    ['homs', 'tartus'],
    ['tartus', 'latakia'],
    ['latakia', 'idlib'],
  ];

  connections.forEach(([aId, bId], idx) => {
    const a = GOVERNORATES.find((g) => g.id === aId);
    const b = GOVERNORATES.find((g) => g.id === bId);
    if (!a || !b) return;
    const ax = a.mapPos[0] * MAP_SCALE;
    const az = a.mapPos[1] * MAP_SCALE;
    const bx = b.mapPos[0] * MAP_SCALE;
    const bz = b.mapPos[1] * MAP_SCALE;
    const mx = (ax + bx) * 0.5 + (idx % 2 === 0 ? 0.5 : -0.5);
    const mz = (az + bz) * 0.5 + (idx % 2 === 0 ? -0.4 : 0.4);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ax, 1.32, az),
      new THREE.Vector3(mx, 1.35, mz),
      new THREE.Vector3(bx, 1.32, bz),
    ]);
    const roadGeom = new THREE.TubeGeometry(curve, 24, 0.22, 6, false);
    roadGeom.scale(1, 0.14, 1);
    const roadMesh = new THREE.Mesh(roadGeom, highwayMat);
    roadMesh.position.y = 1.16;
    group.add(roadMesh);
    disposables.push(roadGeom);

    const stripeGeom = new THREE.TubeGeometry(curve, 24, 0.05, 4, false);
    stripeGeom.scale(1, 0.14, 1);
    const stripeMesh = new THREE.Mesh(stripeGeom, highwayStripeMat);
    stripeMesh.position.y = 1.2;
    group.add(stripeMesh);
    disposables.push(stripeGeom);

    // Spawn 2 moving vehicles (car + coach bus) per major highway route
    for (let v = 0; v < 2; v++) {
      const mover = new THREE.Group();
      const mat = carColorMats[(idx + v) % carColorMats.length];
      if (v === 1 && idx % 2 === 0) {
        const bus = new THREE.Mesh(busBodyGeom, mat);
        bus.position.y = 0.2;
        const winBand = new THREE.Mesh(carCabGeom, carGlassMat);
        winBand.scale.set(1.18, 0.85, 2.0);
        winBand.position.y = 0.28;
        mover.add(bus, winBand);
      } else {
        const body = new THREE.Mesh(carBodyGeom, mat);
        body.position.y = 0.14;
        const cab = new THREE.Mesh(carCabGeom, carGlassMat);
        cab.position.set(0, 0.3, -0.04);
        mover.add(body, cab);
      }
      group.add(mover);
      highwayMovers.push({
        mesh: mover,
        curve,
        progress: (v * 0.45 + idx * 0.17) % 1,
        speed: 0.075 + (idx % 3) * 0.015,
        direction: v % 2 === 0 ? 1 : -1,
      });
    }
  });

  // Animated Mediterranean Cargo / Passenger Boats off Latakia & Tartus Coast
  const hullGeom = new THREE.BoxGeometry(0.9, 0.35, 2.2);
  const cabinGeom = new THREE.BoxGeometry(0.62, 0.36, 0.85);
  const shipHullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const shipTrimMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 });
  disposables.push(hullGeom, cabinGeom, shipHullMat, shipTrimMat);

  const shipConfigs: [number, number, number, number][] = [
    [-22, -7.5, 8.5, 0.32],
    [-25.5, 3.2, 9.5, 0.26],
    [-20.5, 11.5, 7.0, 0.35],
  ];
  shipConfigs.forEach(([sx, sz, zSpan, speed], i) => {
    const ship = new THREE.Group();
    const hull = new THREE.Mesh(hullGeom, shipHullMat);
    hull.position.y = 0.16;
    const cabin = new THREE.Mesh(cabinGeom, shipTrimMat);
    cabin.position.set(0, 0.45, -0.2);
    ship.add(hull, cabin);
    group.add(ship);
    seaShips.push({
      mesh: ship,
      baseX: sx,
      baseZ: sz,
      zSpan,
      speed,
      phase: i * 1.9,
    });
  });

  // 8 Governorate Monuments + Urban Surround Clusters + Floating Labels + Raycast Proxies
  const shadowGeom = new THREE.PlaneGeometry(4.4, 4.4);
  const shadowMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: 0.5 });
  const miniHouseGeom = new THREE.BoxGeometry(0.55, 0.48, 0.55);
  const miniHouseMat = new THREE.MeshStandardMaterial({ color: 0xeaddca, roughness: 0.88 });
  const miniDomeGeom = new THREE.SphereGeometry(0.24, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const miniDomeMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.4, metalness: 0.35 });
  disposables.push(shadowGeom, shadowMat, miniHouseGeom, miniHouseMat, miniDomeGeom, miniDomeMat);

  const totalCityClusters = GOVERNORATES.length * 6;
  const cityHouses = new THREE.InstancedMesh(miniHouseGeom, miniHouseMat, totalCityClusters);
  const cityDomes = new THREE.InstancedMesh(miniDomeGeom, miniDomeMat, GOVERNORATES.length * 2);
  let houseInstIdx = 0;
  let domeInstIdx = 0;

  GOVERNORATES.forEach((gov, govIdx) => {
    const gx = gov.mapPos[0] * MAP_SCALE;
    const gz = gov.mapPos[1] * MAP_SCALE;

    const monument = buildGovernorateMonument(gov, animatedWheels, animatedBeacons, disposables);
    monument.position.set(gx, 1.24, gz);
    group.add(monument);

    if (leadingGovId && gov.id === leadingGovId) {
      const crownGroup = new THREE.Group();
      const crownMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.65,
        roughness: 0.2,
        metalness: 0.85,
      });
      const crownBandGeom = new THREE.TorusGeometry(0.62, 0.1, 8, 20);
      const crownBand = new THREE.Mesh(crownBandGeom, crownMat);
      crownBand.rotation.x = Math.PI / 2;
      crownGroup.add(crownBand);

      const spikeGeom = new THREE.ConeGeometry(0.16, 0.52, 6);
      for (let s = 0; s < 5; s++) {
        const a = (s / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(spikeGeom, crownMat);
        spike.position.set(Math.cos(a) * 0.56, 0.24, Math.sin(a) * 0.56);
        crownGroup.add(spike);
      }

      const auraGeom = new THREE.TorusGeometry(2.15, 0.08, 8, 32);
      const auraMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.72 });
      const aura = new THREE.Mesh(auraGeom, auraMat);
      aura.rotation.x = Math.PI / 2;
      aura.position.set(gx, 1.55, gz);
      group.add(aura);

      crownGroup.position.set(gx, 4.7, gz);
      group.add(crownGroup);
      animatedBeacons.push(crownGroup);
      disposables.push(crownMat, crownBandGeom, spikeGeom, auraGeom, auraMat);
    }

    // Orbiting 3D battle soldier sparks around governorates participating in today's battle
    const battlePts = govBattleScores[gov.id] || 0;
    if (battlePts > 0) {
      const orbGroup = new THREE.Group();
      const orbCount = Math.min(8, Math.max(2, Math.ceil(Math.log2(battlePts + 1) * 1.6)));
      const orbGeom = new THREE.SphereGeometry(0.16, 8, 6);
      const orbMat = new THREE.MeshBasicMaterial({ color: gov.accentColor });
      for (let o = 0; o < orbCount; o++) {
        const ang = (o / orbCount) * Math.PI * 2;
        const orb = new THREE.Mesh(orbGeom, orbMat);
        orb.position.set(Math.cos(ang) * 2.25, 2.5 + (o % 2) * 0.55, Math.sin(ang) * 2.25);
        orbGroup.add(orb);
      }
      orbGroup.position.set(gx, 0, gz);
      group.add(orbGroup);
      animatedBeacons.push(orbGroup);
      disposables.push(orbGeom, orbMat);
    }

    // Surrounding miniature neighborhood blocks + mosque domes around each governorate hub
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2 + govIdx * 0.4;
      const rad = 2.45 + (k % 2) * 0.55;
      dummy.position.set(gx + Math.cos(ang) * rad, 1.48, gz + Math.sin(ang) * rad);
      dummy.rotation.y = ang;
      dummy.scale.set(0.9 + (k % 2) * 0.25, 0.8 + (k % 3) * 0.35, 0.9);
      dummy.updateMatrix();
      cityHouses.setMatrixAt(houseInstIdx++, dummy.matrix);

      if (k < 2) {
        dummy.position.set(gx + Math.cos(ang) * rad, 1.72 + (k % 3) * 0.08, gz + Math.sin(ang) * rad);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        cityDomes.setMatrixAt(domeInstIdx++, dummy.matrix);
      }
    }

    const shadow = new THREE.Mesh(shadowGeom, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(gx, 1.25, gz);
    group.add(shadow);

    const hCount =
      typeof govHouseCounts[gov.id] === 'number'
        ? govHouseCounts[gov.id]!
        : houses.filter((h) => h.governorateId === gov.id).length;
    const bCount = businesses.filter((b) => b.governorateId === gov.id).length;
    const subtitleLine = governorateSubtitles[gov.id]
      ? governorateSubtitles[gov.id]!.slice(0, 22)
      : battlePts > 0
        ? `⚔️ ${battlePts} جندي · ${hCount} بيت`
        : `${gov.landmarkName} · ${hCount + bCount}`;

    const badgeTex = createGovernorateBadgeTexture(
      gov.name,
      subtitleLine,
      gov.accentColor,
      maxAnisotropy,
    );
    disposables.push(badgeTex);

    const spriteMat = new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false });
    const labelSprite = new THREE.Sprite(spriteMat);
    labelSprite.position.set(gx, 6.2, gz);
    labelSprite.scale.set(5.2, 1.92, 1);
    labelSprite.renderOrder = 20;
    group.add(labelSprite);
    disposables.push(spriteMat);

    const proxyGeom = new THREE.CylinderGeometry(2.6, 2.6, 5.8, 10);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const proxy = new THREE.Mesh(proxyGeom, proxyMat);
    proxy.position.set(gx, 3.8, gz);
    proxy.layers.set(1);
    proxy.userData = {
      type: 'governorate',
      governorateId: gov.id,
    };
    group.add(proxy);
    raycastTargets.push(proxy);
    disposables.push(proxyGeom, proxyMat);
  });

  cityHouses.instanceMatrix.needsUpdate = true;
  cityDomes.instanceMatrix.needsUpdate = true;
  cityHouses.computeBoundingSphere();
  cityDomes.computeBoundingSphere();
  group.add(cityHouses, cityDomes);

  const updateAnimation = (delta: number, elapsed: number) => {
    for (let i = 0; i < animatedWheels.length; i++) {
      animatedWheels[i].rotation.z -= delta * 0.9;
    }
    for (let i = 0; i < animatedBeacons.length; i++) {
      animatedBeacons[i].rotation.y += delta * 1.4;
    }
    const mapMat = waterMesh.material as THREE.MeshStandardMaterial;
    if (mapMat.map) {
      mapMat.map.offset.x = (mapMat.map.offset.x + delta * 0.015) % 1;
    }

    for (let i = 0; i < highwayMovers.length; i++) {
      const m = highwayMovers[i];
      m.progress += delta * m.speed * m.direction;
      if (m.progress > 1) m.progress = 0;
      else if (m.progress < 0) m.progress = 1;

      m.curve.getPointAt(m.progress, _tmpPos);
      m.curve.getTangentAt(m.progress, _tmpTan);
      m.mesh.position.set(_tmpPos.x, 1.35, _tmpPos.z);
      m.mesh.rotation.y = Math.atan2(_tmpTan.x * m.direction, _tmpTan.z * m.direction);
    }

    for (let i = 0; i < seaShips.length; i++) {
      const s = seaShips[i];
      const t = elapsed * s.speed + s.phase;
      const z = s.baseZ + Math.sin(t) * s.zSpan;
      const dz = Math.cos(t);
      s.mesh.position.set(s.baseX, -0.3 + Math.sin(elapsed * 2.2 + s.phase) * 0.05, z);
      s.mesh.rotation.y = dz >= 0 ? 0 : Math.PI;
      s.mesh.rotation.z = Math.sin(elapsed * 1.8 + s.phase) * 0.04;
    }
  };

  return {
    group,
    raycastTargets,
    animatedWheels,
    animatedBeacons,
    waterMesh,
    updateAnimation,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
