import * as THREE from 'three';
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

export function createHumanCharacter(shirtColor = 0xffffff): HumanCharacterHandle {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: { dispose: () => void }[] = [];

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe5c298, roughness: 0.8, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3d2817, roughness: 0.9, metalness: 0.05 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf5f2eb, roughness: 0.8, metalness: 0.05 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.03 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.1 });
  disposables.push(skinMat, hairMat, shirtMat, pantsMat, shoeMat);

  // Soft contact shadow
  const shadowTex = createContactShadowTexture();
  const shGeom = new THREE.PlaneGeometry(1.2, 1.2);
  const shMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.5,
  });
  const shadow = new THREE.Mesh(shGeom, shMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  root.add(shadow);
  disposables.push(shadowTex, shGeom, shMat);

  // Voxel / Blocky Geometries
  const legGeom = new THREE.BoxGeometry(0.14, 0.44, 0.16);
  const shoeGeom = new THREE.BoxGeometry(0.16, 0.1, 0.22);
  const torsoGeom = new THREE.BoxGeometry(0.42, 0.48, 0.24);
  const headGeom = new THREE.BoxGeometry(0.32, 0.32, 0.32);
  const hairGeom = new THREE.BoxGeometry(0.34, 0.14, 0.34);
  const armGeom = new THREE.BoxGeometry(0.12, 0.42, 0.14);
  disposables.push(legGeom, shoeGeom, torsoGeom, headGeom, hairGeom, armGeom);

  const buildLeg = (xOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 0.52, 0);

    const leg = new THREE.Mesh(legGeom, pantsMat);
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

  const torso = new THREE.Mesh(torsoGeom, shirtMat);
  torso.position.y = 0.82;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.08, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(headGeom, skinMat);
  head.position.y = 0.16;
  head.castShadow = true;
  headGroup.add(head);

  const eyeGeom = new THREE.BoxGeometry(0.04, 0.04, 0.02);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
  disposables.push(eyeGeom, eyeMat);
  [-0.07, 0.07].forEach((ex) => {
    const eye = new THREE.Mesh(eyeGeom, eyeMat);
    eye.position.set(ex, 0.18, -0.165);
    headGroup.add(eye);
  });

  const hair = new THREE.Mesh(hairGeom, hairMat);
  hair.position.set(0, 0.35, 0);
  headGroup.add(hair);

  const buildArm = (xOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 1.0, 0);

    const arm = new THREE.Mesh(armGeom, shirtMat);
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
