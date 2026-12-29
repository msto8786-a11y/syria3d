import * as THREE from 'three';
import { DEFAULT_AVATAR_CONFIG, type AvatarConfig } from '../data/syriaData';
import { createContactShadowTexture } from './proceduralTextures';

export interface HumanCharacterHandle {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  walkPhase: number;
  dispose: () => void;
}

export function createHumanCharacter(
  configInput: AvatarConfig | number = DEFAULT_AVATAR_CONFIG,
): HumanCharacterHandle {
  const config: AvatarConfig =
    typeof configInput === 'number'
      ? {
          ...DEFAULT_AVATAR_CONFIG,
          clothesColor: `#${configInput.toString(16).padStart(6, '0')}`,
        }
      : configInput;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const skinMat = track(
    new THREE.MeshStandardMaterial({ color: config.skinColor, roughness: 0.78, metalness: 0.02 }),
  );
  const hairMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2b1d12, roughness: 0.88, metalness: 0.05 }),
  );
  const primaryMat = track(
    new THREE.MeshStandardMaterial({ color: config.clothesColor, roughness: 0.74, metalness: 0.06 }),
  );
  const creamMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf5efe3, roughness: 0.82, metalness: 0.03 }),
  );
  const pantsMat = track(
    new THREE.MeshStandardMaterial({
      color: config.outfit === 'traditional-male' ? 0x1e2430 : 0x1e293b,
      roughness: 0.85,
      metalness: 0.03,
    }),
  );
  const shoeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.1 }),
  );
  const goldTrimMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2a84b, roughness: 0.32, metalness: 0.6 }),
  );

  // Soft contact shadow
  const shadowTex = track(createContactShadowTexture());
  const shGeom = track(new THREE.PlaneGeometry(1.2, 1.2));
  const shMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    }),
  );
  const shadow = new THREE.Mesh(shGeom, shMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  root.add(shadow);

  // Core geometries
  const isTraditional = config.outfit === 'traditional-male';
  const isHijab = config.outfit === 'hijab-female';
  const isCasualFemale = config.outfit === 'casual-female';

  const legGeom = track(new THREE.BoxGeometry(isTraditional ? 0.17 : 0.14, 0.44, isTraditional ? 0.19 : 0.16));
  const shoeGeom = track(new THREE.BoxGeometry(0.16, 0.1, 0.22));
  const torsoGeom = track(new THREE.BoxGeometry(0.42, 0.48, 0.24));
  const headGeom = track(new THREE.BoxGeometry(0.32, 0.32, 0.32));
  const armGeom = track(new THREE.BoxGeometry(0.12, 0.42, 0.14));

  const buildLeg = (xOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 0.52, 0);

    const leg = new THREE.Mesh(legGeom, isHijab ? primaryMat : pantsMat);
    leg.position.y = -0.22;
    leg.castShadow = true;
    pivot.add(leg);

    const shoe = new THREE.Mesh(shoeGeom, shoeMat);
    shoe.position.set(0, -0.47, -0.04);
    shoe.castShadow = true;
    pivot.add(shoe);

    bodyGroup.add(pivot);
    return pivot;
  };

  const leftLegPivot = buildLeg(-0.11);
  const rightLegPivot = buildLeg(0.11);

  // Torso & outfit styling
  const torsoMat = isTraditional ? creamMat : primaryMat;
  const torso = new THREE.Mesh(torsoGeom, torsoMat);
  torso.position.y = 0.82;
  torso.castShadow = true;
  bodyGroup.add(torso);

  if (isTraditional) {
    // Traditional Damascene open embroidered vest (صدرية شامية) + waist sash
    const vestSideGeom = track(new THREE.BoxGeometry(0.14, 0.45, 0.26));
    [-0.14, 0.14].forEach((vx) => {
      const panel = new THREE.Mesh(vestSideGeom, primaryMat);
      panel.position.set(vx, 0.83, 0);
      panel.castShadow = true;
      bodyGroup.add(panel);
    });
    const vestBackGeom = track(new THREE.BoxGeometry(0.44, 0.45, 0.08));
    const vestBack = new THREE.Mesh(vestBackGeom, primaryMat);
    vestBack.position.set(0, 0.83, 0.1);
    bodyGroup.add(vestBack);

    const sashGeom = track(new THREE.BoxGeometry(0.45, 0.11, 0.27));
    const sash = new THREE.Mesh(sashGeom, goldTrimMat);
    sash.position.y = 0.59;
    bodyGroup.add(sash);
  } else if (isHijab) {
    // Flowing Abaya skirt & modest gold hem trim
    const skirtGeom = track(new THREE.BoxGeometry(0.46, 0.42, 0.28));
    const skirt = new THREE.Mesh(skirtGeom, primaryMat);
    skirt.position.y = 0.38;
    skirt.castShadow = true;
    bodyGroup.add(skirt);

    const trimGeom = track(new THREE.BoxGeometry(0.47, 0.05, 0.29));
    const trim = new THREE.Mesh(trimGeom, goldTrimMat);
    trim.position.y = 0.19;
    bodyGroup.add(trim);
  } else if (isCasualFemale) {
    // Longer modern tunic hem
    const tunicGeom = track(new THREE.BoxGeometry(0.44, 0.22, 0.26));
    const tunic = new THREE.Mesh(tunicGeom, primaryMat);
    tunic.position.y = 0.53;
    tunic.castShadow = true;
    bodyGroup.add(tunic);
  }

  // Head & Headgear / Hair
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.08, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(headGeom, skinMat);
  head.position.y = 0.16;
  head.castShadow = true;
  headGroup.add(head);

  const eyeGeom = track(new THREE.BoxGeometry(0.04, 0.04, 0.02));
  const eyeMat = track(new THREE.MeshBasicMaterial({ color: 0x111827 }));
  [-0.07, 0.07].forEach((ex) => {
    const eye = new THREE.Mesh(eyeGeom, eyeMat);
    eye.position.set(ex, 0.18, -0.165);
    headGroup.add(eye);
  });

  if (isTraditional) {
    // Classic Levantine Tarboosh (طربوش دمشقي) + dark hair base
    const hairGeom = track(new THREE.BoxGeometry(0.34, 0.09, 0.34));
    const hair = new THREE.Mesh(hairGeom, hairMat);
    hair.position.set(0, 0.32, 0);
    headGroup.add(hair);

    const tarbooshMat = track(
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.72, metalness: 0.06 }),
    );
    const tarbooshGeom = track(new THREE.CylinderGeometry(0.13, 0.15, 0.18, 12));
    const tarboosh = new THREE.Mesh(tarbooshGeom, tarbooshMat);
    tarboosh.position.set(0, 0.43, 0);
    tarboosh.castShadow = true;
    headGroup.add(tarboosh);

    const tasselGeom = track(new THREE.BoxGeometry(0.03, 0.14, 0.03));
    const tassel = new THREE.Mesh(tasselGeom, hairMat);
    tassel.position.set(0.14, 0.42, 0.02);
    headGroup.add(tassel);
  } else if (isHijab) {
    // Hijab headscarf wrap around head & shoulders
    const hijabTopGeom = track(new THREE.BoxGeometry(0.36, 0.15, 0.36));
    const hijabTop = new THREE.Mesh(hijabTopGeom, creamMat);
    hijabTop.position.set(0, 0.29, 0.01);
    headGroup.add(hijabTop);

    const hijabBackGeom = track(new THREE.BoxGeometry(0.36, 0.36, 0.14));
    const hijabBack = new THREE.Mesh(hijabBackGeom, creamMat);
    hijabBack.position.set(0, 0.14, 0.12);
    headGroup.add(hijabBack);

    const hijabSideGeom = track(new THREE.BoxGeometry(0.06, 0.3, 0.32));
    [-0.16, 0.16].forEach((sx) => {
      const side = new THREE.Mesh(hijabSideGeom, creamMat);
      side.position.set(sx, 0.14, 0.02);
      headGroup.add(side);
    });
  } else if (isCasualFemale) {
    // Styled longer hair
    const hairTopGeom = track(new THREE.BoxGeometry(0.35, 0.14, 0.35));
    const hairTop = new THREE.Mesh(hairTopGeom, hairMat);
    hairTop.position.set(0, 0.34, 0.01);
    headGroup.add(hairTop);

    const hairBackGeom = track(new THREE.BoxGeometry(0.35, 0.38, 0.12));
    const hairBack = new THREE.Mesh(hairBackGeom, hairMat);
    hairBack.position.set(0, 0.11, 0.14);
    headGroup.add(hairBack);
  } else {
    // Casual male hair
    const hairGeom = track(new THREE.BoxGeometry(0.34, 0.14, 0.34));
    const hair = new THREE.Mesh(hairGeom, hairMat);
    hair.position.set(0, 0.35, 0);
    headGroup.add(hair);
  }

  const buildArm = (xOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 1.0, 0);

    const arm = new THREE.Mesh(armGeom, isTraditional ? creamMat : primaryMat);
    arm.position.y = -0.21;
    arm.castShadow = true;
    pivot.add(arm);

    bodyGroup.add(pivot);
    return pivot;
  };

  const leftArmPivot = buildArm(-0.28);
  const rightArmPivot = buildArm(0.28);

  return {
    root,
    bodyGroup,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    walkPhase: 0,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function animateHumanCharacter(
  handle: HumanCharacterHandle,
  speedRatio: number,
  delta: number,
  elapsed: number,
): void {
  if (speedRatio > 0.03) {
    handle.walkPhase += delta * (9.0 + speedRatio * 5.0);
    const swing = Math.sin(handle.walkPhase) * 0.75 * Math.min(1, speedRatio);
    const bob = Math.abs(Math.sin(handle.walkPhase)) * 0.04;

    handle.leftLegPivot.rotation.x = swing;
    handle.rightLegPivot.rotation.x = -swing;
    handle.leftArmPivot.rotation.x = -swing * 0.9;
    handle.rightArmPivot.rotation.x = swing * 0.9;
    handle.bodyGroup.position.y = THREE.MathUtils.damp(handle.bodyGroup.position.y, bob, 16, delta);
  } else {
    const breath = Math.sin(elapsed * 2.2) * 0.008;
    handle.leftLegPivot.rotation.x = THREE.MathUtils.damp(handle.leftLegPivot.rotation.x, 0, 14, delta);
    handle.rightLegPivot.rotation.x = THREE.MathUtils.damp(handle.rightLegPivot.rotation.x, 0, 14, delta);
    handle.leftArmPivot.rotation.x = THREE.MathUtils.damp(handle.leftArmPivot.rotation.x, 0, 14, delta);
    handle.rightArmPivot.rotation.x = THREE.MathUtils.damp(handle.rightArmPivot.rotation.x, 0, 14, delta);
    handle.bodyGroup.position.y = THREE.MathUtils.damp(handle.bodyGroup.position.y, breath, 10, delta);
  }
}
