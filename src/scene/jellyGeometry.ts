import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { JELLY_PALETTE, normalizeColorId, normalizeMaterialId } from '../palette';
import { JellyColorId, JellyMaterialId, ShapeKind } from '../types';

export const JELLY_RADIUS = 0.48;

let cachedGeometries: Record<ShapeKind, THREE.BufferGeometry> | null = null;
let cachedInnerGeos: Record<ShapeKind, THREE.BufferGeometry> | null = null;
let cachedBubbleGeo: THREE.SphereGeometry | null = null;
let cachedHighlightGeo: THREE.SphereGeometry | null = null;
let cachedEyeGeo: THREE.SphereGeometry | null = null;
let cachedBlushGeo: THREE.SphereGeometry | null = null;
let cachedEyeMat: THREE.MeshPhysicalMaterial | null = null;
let cachedHighlightMat: THREE.MeshBasicMaterial | null = null;
let cachedBubbleMat: THREE.MeshBasicMaterial | null = null;
let cachedShadowGeo: THREE.CircleGeometry | null = null;
let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedGlareGeo: THREE.SphereGeometry | null = null;
let cachedCrownGeo: THREE.TorusGeometry | null = null;

function createTriangleGeometry(scaleFactor = 1.0): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const r = 0.45 * scaleFactor;
  const cornerR = 0.13 * scaleFactor;

  const angles = [Math.PI / 2, Math.PI / 2 + (Math.PI * 2) / 3, Math.PI / 2 + (Math.PI * 4) / 3];
  const pts = angles.map((a) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r - 0.05 * scaleFactor));

  for (let i = 0; i < 3; i++) {
    const prev = pts[(i + 2) % 3];
    const curr = pts[i];
    const next = pts[(i + 1) % 3];

    const v1 = new THREE.Vector2().subVectors(prev, curr).normalize();
    const v2 = new THREE.Vector2().subVectors(next, curr).normalize();

    const p1 = new THREE.Vector2().copy(curr).addScaledVector(v1, cornerR);
    const p2 = new THREE.Vector2().copy(curr).addScaledVector(v2, cornerR);

    if (i === 0) shape.moveTo(p1.x, p1.y);
    else shape.lineTo(p1.x, p1.y);
    shape.quadraticCurveTo(curr.x, curr.y, p2.x, p2.y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.34 * scaleFactor,
    bevelEnabled: true,
    bevelThickness: 0.16 * scaleFactor,
    bevelSize: 0.13 * scaleFactor,
    bevelOffset: 0,
    bevelSegments: 6,
    curveSegments: 12,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function getBaseGeometry(shape: ShapeKind): THREE.BufferGeometry {
  if (!cachedGeometries) {
    cachedGeometries = {
      circle: new THREE.SphereGeometry(0.47, 28, 22),
      square: new RoundedBoxGeometry(0.76, 0.76, 0.76, 5, 0.23),
      triangle: createTriangleGeometry(1.04),
    };
  }
  return cachedGeometries[shape];
}

function getInnerCoreGeometry(shape: ShapeKind): THREE.BufferGeometry {
  if (!cachedInnerGeos) {
    cachedInnerGeos = {
      circle: new THREE.SphereGeometry(0.29, 16, 12),
      square: new RoundedBoxGeometry(0.46, 0.46, 0.46, 3, 0.14),
      triangle: createTriangleGeometry(0.6),
    };
  }
  return cachedInnerGeos[shape];
}

export function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(4, 38, 66, 0.28)');
  grad.addColorStop(0.5, 'rgba(14, 128, 158, 0.12)');
  grad.addColorStop(1, 'rgba(14, 128, 158, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  cachedShadowTex = new THREE.CanvasTexture(canvas);
  return cachedShadowTex;
}

export interface JellyVisual {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  shadowMesh: THREE.Mesh;
  uniforms: {
    uVelocityLag: { value: THREE.Vector3 };
    uTime: { value: number };
    uHighlight: { value: number };
    uWobbleAmp: { value: number };
  };
  setScaleOverride: (s: number) => void;
  updateJiggle: (elapsed: number, wobbleBoost: number) => void;
  dispose: () => void;
}

/**
 * Builds a color-faithful 3D object with customizable shape, color, and material
 * ('matte' | 'glossy' | 'jelly' | 'metallic') or a special golden trophy reward.
 */
export function createJellyObject(
  shape: ShapeKind,
  colorId: JellyColorId,
  materialId?: JellyMaterialId,
  isReward = false
): JellyVisual {
  const safeId = normalizeColorId(colorId);
  const safeMat = isReward ? 'metallic' : normalizeMaterialId(materialId);
  const palette = JELLY_PALETTE[safeId];
  const baseGeo = getBaseGeometry(shape);
  const innerGeo = getInnerCoreGeometry(shape);

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const baseColor = isReward ? new THREE.Color('#ffbf24') : new THREE.Color(palette.baseHex);
  const tipColor = isReward ? new THREE.Color('#fff5bf') : new THREE.Color(palette.tipHex);
  const rimColor = isReward ? new THREE.Color('#ffe066') : new THREE.Color(palette.rimHex);
  const coreTint = baseColor.clone().lerp(tipColor, 0.42);

  const materials: THREE.Material[] = [];

  // Material presets — zero transmission & zero iridescence so colors stay locked & crisp!
  const matConfig =
    safeMat === 'glossy'
      ? {
          roughness: 0.14,
          metalness: 0.06,
          clearcoat: 0.96,
          clearcoatRoughness: 0.08,
          sheen: 0.0,
          opacity: 0.98,
          transparent: false,
          envMapIntensity: 0.85,
          emissiveIntensity: 0.06,
          coreOpacity: 0.0,
          glareOpacity: 0.62,
          bubbleOpacity: 0.0,
        }
      : safeMat === 'jelly'
      ? {
          roughness: 0.28,
          metalness: 0.02,
          clearcoat: 0.45,
          clearcoatRoughness: 0.22,
          sheen: 0.25,
          opacity: 0.78,
          transparent: true,
          envMapIntensity: 0.55,
          emissiveIntensity: 0.1,
          coreOpacity: 0.88,
          glareOpacity: 0.42,
          bubbleOpacity: 0.72,
        }
      : safeMat === 'metallic'
      ? {
          roughness: isReward ? 0.16 : 0.24,
          metalness: isReward ? 0.88 : 0.78,
          clearcoat: 0.55,
          clearcoatRoughness: 0.14,
          sheen: 0.0,
          opacity: 1.0,
          transparent: false,
          envMapIntensity: 1.05,
          emissiveIntensity: isReward ? 0.2 : 0.05,
          coreOpacity: 0.0,
          glareOpacity: 0.48,
          bubbleOpacity: 0.0,
        }
      : {
          // matte (default): velvety soft frosted gummy
          roughness: 0.62,
          metalness: 0.0,
          clearcoat: 0.06,
          clearcoatRoughness: 0.58,
          sheen: 0.6,
          opacity: 0.96,
          transparent: false,
          envMapIntensity: 0.35,
          emissiveIntensity: 0.07,
          coreOpacity: 0.0,
          glareOpacity: 0.18,
          bubbleOpacity: 0.0,
        };

  const baseEmissiveIntensity = matConfig.emissiveIntensity;

  // 1) Outer shell styled by selected material preset
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    emissive: baseColor.clone(),
    emissiveIntensity: baseEmissiveIntensity,
    roughness: matConfig.roughness,
    metalness: matConfig.metalness,
    transmission: 0.0,
    iridescence: 0.0,
    clearcoat: matConfig.clearcoat,
    clearcoatRoughness: matConfig.clearcoatRoughness,
    sheen: matConfig.sheen,
    sheenRoughness: 0.62,
    sheenColor: tipColor.clone(),
    reflectivity: safeMat === 'matte' ? 0.22 : 0.65,
    transparent: matConfig.transparent,
    opacity: matConfig.opacity,
    depthWrite: true,
    envMapIntensity: matConfig.envMapIntensity,
  });
  materials.push(shellMat);

  const shellMesh = new THREE.Mesh(baseGeo, shellMat);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = false;
  shellMesh.renderOrder = 4;
  bodyGroup.add(shellMesh);

  // 2) Inner core (visible only on translucent 'jelly' material)
  const coreMat = new THREE.MeshStandardMaterial({
    color: coreTint,
    emissive: baseColor.clone(),
    emissiveIntensity: 0.2,
    roughness: 0.42,
    metalness: 0.02,
    transparent: true,
    opacity: matConfig.coreOpacity,
  });
  materials.push(coreMat);

  const coreMesh = new THREE.Mesh(innerGeo, coreMat);
  coreMesh.position.y = 0.02;
  coreMesh.renderOrder = 2;
  coreMesh.visible = matConfig.coreOpacity > 0.01;
  bodyGroup.add(coreMesh);

  if (!cachedBubbleGeo) {
    cachedBubbleGeo = new THREE.SphereGeometry(0.042, 12, 10);
    cachedHighlightGeo = new THREE.SphereGeometry(0.024, 8, 8);
    cachedEyeGeo = new THREE.SphereGeometry(0.055, 14, 12);
    cachedBlushGeo = new THREE.SphereGeometry(0.046, 10, 8);
    cachedEyeMat = new THREE.MeshPhysicalMaterial({
      color: 0x071a30,
      roughness: 0.04,
      metalness: 0.15,
      clearcoat: 1.0,
    });
    cachedHighlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    cachedBubbleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.68,
    });
  }

  // Suspended tiny air bubbles trapped inside the jelly
  const bubbleOffsets: [number, number, number, number][] = [
    [-0.17, 0.14, 0.12, 0.9],
    [0.19, -0.11, 0.08, 0.68],
    [0.12, 0.19, -0.1, 0.52],
    [-0.14, -0.16, -0.08, 0.72],
    [0.02, 0.23, 0.14, 0.45],
  ];
  const bubbleGroup = new THREE.Group();
  bubbleGroup.visible = matConfig.bubbleOpacity > 0.01;
  bubbleOffsets.forEach(([bx, by, bz, bs]) => {
    const b = new THREE.Mesh(cachedBubbleGeo!, cachedBubbleMat!);
    b.position.set(bx, by, bz);
    b.scale.setScalar(bs);
    b.renderOrder = 3;
    bubbleGroup.add(b);
  });
  bodyGroup.add(bubbleGroup);

  // Specular highlight tuned to material preset
  const glareMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: matConfig.glareOpacity,
    depthWrite: false,
  });
  materials.push(glareMat);

  if (!cachedGlareGeo) {
    cachedGlareGeo = new THREE.SphereGeometry(0.16, 12, 10);
  }
  const glare = new THREE.Mesh(cachedGlareGeo, glareMat);
  if (shape === 'circle') {
    glare.position.set(-0.18, 0.26, 0.29);
    glare.scale.set(1.1, 0.42, 0.22);
    glare.rotation.set(-0.35, -0.45, 0.55);
  } else if (shape === 'square') {
    glare.position.set(-0.18, 0.24, 0.36);
    glare.scale.set(1.25, 0.38, 0.18);
    glare.rotation.set(-0.2, -0.15, 0.32);
  } else {
    glare.position.set(-0.11, 0.21, 0.31);
    glare.scale.set(0.82, 0.32, 0.16);
    glare.rotation.set(-0.2, -0.25, 0.92);
  }
  glare.renderOrder = 6;
  bodyGroup.add(glare);

  // Dynamic iridescent back-side rim halo (subtle always, vivid on hover/action)
  const haloMat = new THREE.MeshBasicMaterial({
    color: rimColor.clone(),
    transparent: true,
    opacity: 0.1,
    side: THREE.BackSide,
    depthWrite: false,
  });
  materials.push(haloMat);
  const haloMesh = new THREE.Mesh(baseGeo, haloMat);
  haloMesh.scale.setScalar(1.07);
  haloMesh.renderOrder = 1;
  bodyGroup.add(haloMesh);

  // Cute glossy glass bead eyes with harmonious soft cheek blush
  const blushMat = new THREE.MeshBasicMaterial({
    color: baseColor.clone().lerp(new THREE.Color(0xffb8d8), 0.6),
    transparent: true,
    opacity: 0.52,
  });
  materials.push(blushMat);

  const faceZ = shape === 'square' ? 0.37 : shape === 'triangle' ? 0.31 : 0.44;
  const faceY = shape === 'triangle' ? -0.05 : 0.03;
  const eyeSpread = shape === 'triangle' ? 0.12 : 0.14;

  const faceGroup = new THREE.Group();
  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(cachedEyeGeo!, cachedEyeMat!);
    eye.position.set(side * eyeSpread, faceY, faceZ);
    eye.scale.set(0.88, 1.24, 0.72);
    eye.renderOrder = 5;

    const glint = new THREE.Mesh(cachedHighlightGeo!, cachedHighlightMat!);
    glint.position.set(side * eyeSpread + 0.015, faceY + 0.028, faceZ + 0.038);
    glint.renderOrder = 6;

    const blush = new THREE.Mesh(cachedBlushGeo!, blushMat);
    blush.position.set(side * (eyeSpread + 0.085), faceY - 0.068, faceZ - 0.032);
    blush.scale.set(1.25, 0.65, 0.45);
    blush.renderOrder = 5;

    faceGroup.add(eye, glint, blush);
  });
  bodyGroup.add(faceGroup);

  // Golden crown halo ring for weekly reward trophy jellies!
  if (isReward) {
    if (!cachedCrownGeo) {
      cachedCrownGeo = new THREE.TorusGeometry(0.46, 0.038, 10, 24);
    }
    const crownMat = new THREE.MeshBasicMaterial({
      color: 0xffe45e,
      transparent: true,
      opacity: 0.9,
    });
    materials.push(crownMat);
    const crown = new THREE.Mesh(cachedCrownGeo, crownMat);
    crown.rotation.x = Math.PI / 2 - 0.25;
    crown.position.y = 0.56;
    crown.scale.setScalar(0.55);
    bodyGroup.add(crown);
  }

  // Soft tinted caustic contact glow floating subtly underneath
  if (!cachedShadowGeo) {
    cachedShadowGeo = new THREE.CircleGeometry(0.56, 24);
    cachedShadowGeo.rotateX(-Math.PI / 2);
  }
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    color: baseColor.clone(),
    transparent: true,
    depthWrite: false,
    opacity: 0.48,
  });
  materials.push(shadowMat);

  const shadowMesh = new THREE.Mesh(cachedShadowGeo, shadowMat);
  shadowMesh.position.y = 0.012;

  const uniforms = {
    uVelocityLag: { value: new THREE.Vector3(0, 0, 0) },
    uTime: { value: Math.random() * 10 },
    uHighlight: { value: 0 },
    uWobbleAmp: { value: 0 },
  };

  return {
    root,
    bodyGroup,
    shadowMesh,
    uniforms,
    setScaleOverride: (s: number) => {
      root.scale.setScalar(s);
    },
    updateJiggle: (elapsed: number, wobbleBoost: number) => {
      const t = elapsed * 8.5 + uniforms.uTime.value * 0.4;
      const amp = 0.024 + wobbleBoost * 0.145;
      const jx = Math.sin(t * 1.15) * amp;
      const jy = Math.cos(t * 1.45) * amp;
      const jz = Math.sin(t * 0.92 + 1.2) * amp;

      bodyGroup.scale.set(1 + jx - jy * 0.45, 1 + jy, 1 + jz - jy * 0.45);
      bubbleGroup.position.set(jx * 0.42, -jy * 0.36, jz * 0.36);

      // Keep jelly color completely stable; only gently lift highlight when hovered/dragged
      const hl = uniforms.uHighlight.value;
      shellMat.emissiveIntensity = baseEmissiveIntensity + hl * 0.14;
      coreMat.emissiveIntensity = 0.2 + hl * 0.14;
      haloMat.opacity = (isReward ? 0.26 : 0.06) + hl * 0.24;
    },
    dispose: () => {
      materials.forEach((m) => m.dispose());
    },
  };
}
