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

export function createHumanCharacter(accentColor = 0xd97706): HumanCharacterHandle {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const skinMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe5c298, roughness: 0.78, metalness: 0.02 }),
  );
  const hairMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2b1d12, roughness: 0.88, metalness: 0.05 }),
  );
  const primaryMat = track(
    new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.74, metalness: 0.06 }),
  );
  const creamMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf5efe3, roughness: 0.82, metalness: 0.03 }),
  );
  const pantsMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.03 }),
  );
  const shoeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.1 }),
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

  const legGeom = track(new THREE.BoxGeometry(0.14, 0.44, 0.16));
  const shoeGeom = track(new THREE.BoxGeometry(0.16, 0.1, 0.22));
  const torsoGeom = track(new THREE.BoxGeometry(0.42, 0.48, 0.24));
  const vestPanelGeom = track(new THREE.BoxGeometry(0.16, 0.44, 0.26));
  const headGeom = track(new THREE.BoxGeometry(0.32, 0.32, 0.32));
  const armGeom = track(new THREE.BoxGeometry(0.12, 0.42, 0.14));
  const handGeom = track(new THREE.BoxGeometry(0.1, 0.1, 0.12));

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

  // Clean Syrian-inspired vest over cream shirt
  const torso = new THREE.Mesh(torsoGeom, creamMat);
  torso.position.y = 0.82;
  torso.castShadow = true;
  bodyGroup.add(torso);

  [-0.12, 0.12].forEach((vx) => {
    const panel = new THREE.Mesh(vestPanelGeom, primaryMat);
    panel.position.set(vx, 0.82, 0);
    panel.castShadow = true;
    bodyGroup.add(panel);
  });

  const buildArm = (xOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 1.02, 0);

    const arm = new THREE.Mesh(armGeom, creamMat);
    arm.position.y = -0.18;
    arm.castShadow = true;
    pivot.add(arm);

    const hand = new THREE.Mesh(handGeom, skinMat);
    hand.position.y = -0.42;
    pivot.add(hand);

    bodyGroup.add(pivot);
    return pivot;
  };

  const leftArmPivot = buildArm(-0.29);
  const rightArmPivot = buildArm(0.29);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.24, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(headGeom, skinMat);
  head.castShadow = true;
  headGroup.add(head);

  const hairCapGeom = track(new THREE.BoxGeometry(0.35, 0.12, 0.35));
  const hairCap = new THREE.Mesh(hairCapGeom, hairMat);
  hairCap.position.y = 0.14;
  headGroup.add(hairCap);

  const eyeGeom = track(new THREE.BoxGeometry(0.045, 0.045, 0.03));
  const eyeMat = track(new THREE.MeshBasicMaterial({ color: 0x0f172a }));
  [-0.075, 0.075].forEach((ex) => {
    const eye = new THREE.Mesh(eyeGeom, eyeMat);
    eye.position.set(ex, 0.02, -0.165);
    headGroup.add(eye);
  });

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
  character: HumanCharacterHandle,
  speedRatio: number,
  delta: number,
  _elapsed = 0,
): void {
  const isMoving = speedRatio > 0.08;
  if (isMoving) {
    character.walkPhase += delta * (8.5 + speedRatio * 3.5);
    const swing = Math.sin(character.walkPhase) * Math.min(0.68, 0.35 + speedRatio * 0.35);
    character.leftLegPivot.rotation.x = swing;
    character.rightLegPivot.rotation.x = -swing;
    character.leftArmPivot.rotation.x = -swing * 0.72;
    character.rightArmPivot.rotation.x = swing * 0.72;
    character.bodyGroup.position.y = Math.abs(Math.sin(character.walkPhase * 2)) * 0.045;
  } else {
    const damp = Math.min(1, delta * 10);
    character.leftLegPivot.rotation.x *= 1 - damp;
    character.rightLegPivot.rotation.x *= 1 - damp;
    character.leftArmPivot.rotation.x *= 1 - damp;
    character.rightArmPivot.rotation.x *= 1 - damp;
    character.bodyGroup.position.y *= 1 - damp;
  }
}
