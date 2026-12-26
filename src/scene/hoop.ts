import * as THREE from 'three';
import { ThemeMode } from '../types';

// Noticeably taller Vista Aero hoop positioned heroically high against the sky!
export const HOOP_POS = new THREE.Vector3(0, 4.12, -2.65);
export const RIM_RADIUS = 0.88;
export const RIM_TUBE = 0.06;
export const BACKBOARD_Z = HOOP_POS.z - RIM_RADIUS - 0.24; // ~ -3.77
export const BACKBOARD_WIDTH = 3.65;
export const BACKBOARD_HEIGHT = 2.42;
export const BACKBOARD_CENTER_Y = HOOP_POS.y + 0.74;

interface NetNode {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  pinned: boolean;
  col: number;
  row: number;
}

interface NetConstraint {
  a: number;
  b: number;
  restLen: number;
}

export interface SegmentCollider {
  a: THREE.Vector3;
  b: THREE.Vector3;
  radius: number;
}

export class Y2KBasketballHoop {
  public readonly group = new THREE.Group();
  public readonly rimPulse = { value: 0 };
  public readonly poleSegments: SegmentCollider[] = [];
  public readonly baseCollider = {
    x: 0,
    z: BACKBOARD_Z - 1.0,
    radius: 0.78,
    topY: 0.125,
  };

  private rimMat: THREE.MeshPhysicalMaterial;
  private glowRingMat: THREE.MeshBasicMaterial;
  private boardFrontMat: THREE.MeshPhysicalMaterial;
  private boardEdgeMat: THREE.MeshStandardMaterial;
  private tubeMat: THREE.MeshStandardMaterial;
  private poleMat: THREE.MeshStandardMaterial;
  private baseAccentMat: THREE.MeshBasicMaterial;
  private lineMat: THREE.LineBasicMaterial;
  private accentMat: THREE.LineBasicMaterial;
  private netNodes: NetNode[] = [];
  private netConstraints: NetConstraint[] = [];
  private netLineGeo: THREE.BufferGeometry;
  private netAccentGeo: THREE.BufferGeometry;
  private netKnotMesh: THREE.InstancedMesh;
  private knotMatrix = new THREE.Matrix4();
  private knotColor = new THREE.Color();
  private currentBoardTex: THREE.CanvasTexture | null = null;
  private theme: ThemeMode = 'light';

  private readonly cols = 14;
  private readonly rows = 6;
  private readonly netHeight = 1.32;
  private time = 0;

  private tempA = new THREE.Vector3();
  private tempB = new THREE.Vector3();
  private tempDelta = new THREE.Vector3();
  private tempScale = new THREE.Vector3();
  private deco1: THREE.Mesh | null = null;
  private deco2: THREE.Mesh | null = null;
  private extraMaterials: THREE.Material[] = [];
  private disposableGeos: THREE.BufferGeometry[] = [];

  constructor(initialTheme: ThemeMode = 'light') {
    this.theme = initialTheme;

    // Sleek luminous teal/cyan metallic rim (deep blue → light blue → teal palette)
    this.rimMat = new THREE.MeshPhysicalMaterial({
      color: 0x14c9c9,
      emissive: 0x088799,
      emissiveIntensity: 0.26,
      metalness: 0.78,
      roughness: 0.13,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    this.glowRingMat = new THREE.MeshBasicMaterial({
      color: 0x70f2ff,
      transparent: true,
      opacity: 0.0,
    });

    this.boardEdgeMat = new THREE.MeshStandardMaterial({
      color: 0x8ac9eb,
      metalness: 0.86,
      roughness: 0.16,
    });

    this.boardFrontMat = new THREE.MeshPhysicalMaterial({
      roughness: 0.07,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.92,
    });

    this.tubeMat = new THREE.MeshStandardMaterial({
      color: 0xd9f2ff,
      metalness: 0.94,
      roughness: 0.1,
    });

    this.poleMat = new THREE.MeshStandardMaterial({
      color: 0xaed4ed,
      metalness: 0.9,
      roughness: 0.14,
    });

    this.baseAccentMat = new THREE.MeshBasicMaterial({ color: 0x14c9c9 });

    this.lineMat = new THREE.LineBasicMaterial({
      color: 0x0b3e66,
      transparent: true,
      opacity: 0.9,
    });

    this.accentMat = new THREE.LineBasicMaterial({
      color: 0x16c2c4,
      transparent: true,
      opacity: 0.95,
    });

    this.buildBackboardAndFrame();
    this.buildRim();
    const { lineGeo, accentGeo, knotMesh } = this.buildVerletNet();
    this.netLineGeo = lineGeo;
    this.netAccentGeo = accentGeo;
    this.netKnotMesh = knotMesh;

    this.setTheme(initialTheme);
  }

  private renderBackboardTexture(theme: ThemeMode): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 350;
    const ctx = canvas.getContext('2d')!;

    if (theme === 'light') {
      const bg = ctx.createLinearGradient(0, 0, 512, 350);
      bg.addColorStop(0, 'rgba(220, 246, 255, 0.9)');
      bg.addColorStop(0.5, 'rgba(164, 224, 242, 0.82)');
      bg.addColorStop(1, 'rgba(182, 242, 236, 0.88)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 350);
    } else if (theme === 'sunset') {
      const bg = ctx.createLinearGradient(0, 0, 512, 350);
      bg.addColorStop(0, 'rgba(255, 236, 220, 0.92)');
      bg.addColorStop(0.5, 'rgba(255, 202, 186, 0.85)');
      bg.addColorStop(1, 'rgba(232, 170, 198, 0.88)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 350);
    } else if (theme === 'forest') {
      const bg = ctx.createLinearGradient(0, 0, 512, 350);
      bg.addColorStop(0, 'rgba(236, 252, 242, 0.92)');
      bg.addColorStop(0.5, 'rgba(196, 234, 210, 0.86)');
      bg.addColorStop(1, 'rgba(176, 226, 204, 0.9)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 350);
    } else {
      const bg = ctx.createLinearGradient(0, 0, 512, 350);
      bg.addColorStop(0, 'rgba(6, 30, 56, 0.88)');
      bg.addColorStop(0.5, 'rgba(10, 52, 82, 0.84)');
      bg.addColorStop(1, 'rgba(8, 68, 82, 0.88)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 350);
    }

    const isDark = theme === 'dark';
    const primaryStroke =
      theme === 'sunset' ? '#8c2d54' : theme === 'forest' ? '#1c6345' : isDark ? '#4ad6f0' : '#0c4f7a';
    const accentStroke =
      theme === 'sunset' ? '#f2785c' : theme === 'forest' ? '#36a876' : isDark ? '#26e8dc' : '#36c9c9';
    const titleColor =
      theme === 'sunset' ? '#5e1e38' : theme === 'forest' ? '#134a34' : isDark ? '#dff8ff' : '#083254';

    // Classic curved glass gloss sweep across top half
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(512, 0);
    ctx.lineTo(512, 128);
    ctx.bezierCurveTo(360, 175, 160, 105, 0, 152);
    ctx.closePath();
    ctx.fillStyle = isDark ? 'rgba(130, 215, 255, 0.16)' : 'rgba(255, 255, 255, 0.52)';
    ctx.fill();
    ctx.restore();

    // Subtle crisp dot grid
    ctx.fillStyle = isDark ? 'rgba(80, 215, 255, 0.18)' : 'rgba(0, 54, 88, 0.13)';
    for (let y = 28; y < 330; y += 26) {
      for (let x = 28; x < 490; x += 26) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Double frame border
    ctx.strokeStyle = primaryStroke;
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, 484, 322);

    ctx.strokeStyle = accentStroke;
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 464, 302);

    // Shooter's square
    const sqW = 156;
    const sqH = 116;
    const sqX = (512 - sqW) / 2;
    const sqY = 186;
    ctx.strokeStyle = primaryStroke;
    ctx.lineWidth = 9;
    ctx.strokeRect(sqX, sqY, sqW, sqH);

    ctx.strokeStyle = accentStroke;
    ctx.lineWidth = 3;
    ctx.strokeRect(sqX - 7, sqY - 7, sqW + 14, sqH + 14);

    // Clean header badge (no Vista Aero text)
    ctx.fillStyle = titleColor;
    ctx.font = 'bold 20px "IBM Plex Sans Arabic", "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ژله هوپ', 38, 56);

    ctx.textAlign = 'right';
    ctx.fillStyle = accentStroke;
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText('◆ ✦ ●', 472, 56);

    // Bottom horizontal accent bars
    const barGrad = ctx.createLinearGradient(42, 0, 470, 0);
    barGrad.addColorStop(0, primaryStroke);
    barGrad.addColorStop(0.5, accentStroke);
    barGrad.addColorStop(1, primaryStroke);
    ctx.strokeStyle = barGrad;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(42, 310);
    ctx.lineTo(138, 310);
    ctx.moveTo(374, 310);
    ctx.lineTo(470, 310);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public setTheme(theme: ThemeMode): void {
    this.theme = theme;
    if (this.currentBoardTex) {
      this.currentBoardTex.dispose();
    }
    this.currentBoardTex = this.renderBackboardTexture(theme);
    this.boardFrontMat.map = this.currentBoardTex;
    this.boardFrontMat.needsUpdate = true;

    if (theme === 'light') {
      this.rimMat.color.setHex(0x0caeb0);
      this.rimMat.emissive.setHex(0x066d7d);
      this.rimMat.emissiveIntensity = 0.18;
      this.glowRingMat.color.setHex(0x28d6e8);
      this.tubeMat.color.setHex(0xb4d0e0);
      this.poleMat.color.setHex(0x88aec7);
      this.boardEdgeMat.color.setHex(0x3a84ab);
      this.lineMat.color.setHex(0x0a3b61);
      this.accentMat.color.setHex(0x0da6aa);
      this.baseAccentMat.color.setHex(0x0ca6b0);
      this.updateKnotColors(false);
    } else if (theme === 'sunset') {
      this.rimMat.color.setHex(0xe85a4f);
      this.rimMat.emissive.setHex(0xa82e3d);
      this.rimMat.emissiveIntensity = 0.22;
      this.glowRingMat.color.setHex(0xffbe76);
      this.tubeMat.color.setHex(0xe8c4b8);
      this.poleMat.color.setHex(0xc9939e);
      this.boardEdgeMat.color.setHex(0xb05372);
      this.lineMat.color.setHex(0x5c1f3a);
      this.accentMat.color.setHex(0xf2785c);
      this.baseAccentMat.color.setHex(0xe85a4f);
      this.updateKnotColors(false);
    } else if (theme === 'forest') {
      this.rimMat.color.setHex(0x27996e);
      this.rimMat.emissive.setHex(0x135940);
      this.rimMat.emissiveIntensity = 0.2;
      this.glowRingMat.color.setHex(0x6ee7b7);
      this.tubeMat.color.setHex(0xb5d6c3);
      this.poleMat.color.setHex(0x7ca890);
      this.boardEdgeMat.color.setHex(0x368060);
      this.lineMat.color.setHex(0x124732);
      this.accentMat.color.setHex(0x2fb580);
      this.baseAccentMat.color.setHex(0x27996e);
      this.updateKnotColors(false);
    } else {
      this.rimMat.color.setHex(0x28e8dc);
      this.rimMat.emissive.setHex(0x0ca6b5);
      this.rimMat.emissiveIntensity = 0.44;
      this.glowRingMat.color.setHex(0x52e0ff);
      this.tubeMat.color.setHex(0x7ec2eb);
      this.poleMat.color.setHex(0x3a6f9c);
      this.boardEdgeMat.color.setHex(0x18527a);
      this.lineMat.color.setHex(0x8ee8f7);
      this.accentMat.color.setHex(0x2ee8dc);
      this.baseAccentMat.color.setHex(0x28e8dc);
      this.updateKnotColors(true);
    }
  }

  private updateKnotColors(dark: boolean): void {
    if (!this.netKnotMesh) return;
    for (let i = 0; i < this.netNodes.length; i++) {
      const node = this.netNodes[i];
      if (node.row === 0) {
        this.knotColor.setHex(dark ? 0x6ceeff : 0x0e93c4);
      } else if (node.row === this.rows - 1) {
        this.knotColor.setHex(dark ? 0x38f0e0 : 0x14c2ba);
      } else if (node.row % 2 === 0) {
        this.knotColor.setHex(dark ? 0x4ca8e0 : 0x0c4b75);
      } else {
        this.knotColor.setHex(dark ? 0xcdf6ff : 0x56b2d6);
      }
      this.netKnotMesh.setColorAt(i, this.knotColor);
    }
    if (this.netKnotMesh.instanceColor) {
      this.netKnotMesh.instanceColor.needsUpdate = true;
    }
  }

  private buildBackboardAndFrame(): void {
    const boardGeo = new THREE.BoxGeometry(BACKBOARD_WIDTH, BACKBOARD_HEIGHT, 0.09);
    const boardMesh = new THREE.Mesh(boardGeo, [
      this.boardEdgeMat,
      this.boardEdgeMat,
      this.boardEdgeMat,
      this.boardEdgeMat,
      this.boardFrontMat,
      this.boardFrontMat,
    ]);
    boardMesh.position.set(HOOP_POS.x, BACKBOARD_CENTER_Y, BACKBOARD_Z);
    boardMesh.castShadow = true;
    boardMesh.receiveShadow = true;
    this.group.add(boardMesh);

    // Liquid-chrome tubular bumper trim around backboard
    const halfW = BACKBOARD_WIDTH / 2 + 0.04;
    const halfH = BACKBOARD_HEIGHT / 2 + 0.04;
    const r = 0.048;
    const corners = [
      new THREE.Vector3(-halfW, BACKBOARD_CENTER_Y - halfH, BACKBOARD_Z),
      new THREE.Vector3(halfW, BACKBOARD_CENTER_Y - halfH, BACKBOARD_Z),
      new THREE.Vector3(halfW, BACKBOARD_CENTER_Y + halfH, BACKBOARD_Z),
      new THREE.Vector3(-halfW, BACKBOARD_CENTER_Y + halfH, BACKBOARD_Z),
    ];
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      const len = a.distanceTo(b);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), this.tubeMat);
      bar.position.addVectors(a, b).multiplyScalar(0.5);
      bar.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3().subVectors(b, a).normalize()
      );
      this.group.add(bar);

      // Glossy chrome corner orb rivet
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.098, 16, 12), this.tubeMat);
      rivet.position.copy(a);
      this.group.add(rivet);
    }

    // Taller sweeping Vista Aero chrome mast curving down from elevated backboard
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, BACKBOARD_CENTER_Y - 0.15, BACKBOARD_Z - 0.05),
      new THREE.Vector3(0, BACKBOARD_CENTER_Y - 0.32, BACKBOARD_Z - 0.72),
      new THREE.Vector3(0, 2.3, BACKBOARD_Z - 0.96),
      new THREE.Vector3(0, 0, BACKBOARD_Z - 1.0),
    ]);
    const poleGeo = new THREE.TubeGeometry(curve, 28, 0.115, 16, false);
    const pole = new THREE.Mesh(poleGeo, this.poleMat);
    pole.castShadow = true;
    this.group.add(pole);

    // Sample curved pole centerline into capsule segments for exact physics collisions
    const polePts = curve.getPoints(14);
    for (let i = 0; i < polePts.length - 1; i++) {
      this.poleSegments.push({ a: polePts[i], b: polePts[i + 1], radius: 0.115 });
    }

    // Secondary thinner support brace strut for tall architectural look
    const braceCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, BACKBOARD_CENTER_Y + 0.45, BACKBOARD_Z - 0.05),
      new THREE.Vector3(0, BACKBOARD_CENTER_Y + 0.05, BACKBOARD_Z - 0.55),
      new THREE.Vector3(0, 3.05, BACKBOARD_Z - 0.88),
    ]);
    const brace = new THREE.Mesh(new THREE.TubeGeometry(braceCurve, 18, 0.048, 10, false), this.tubeMat);
    this.group.add(brace);

    const bracePts = braceCurve.getPoints(8);
    for (let i = 0; i < bracePts.length - 1; i++) {
      this.poleSegments.push({ a: bracePts[i], b: bracePts[i + 1], radius: 0.048 });
    }

    // Glossy circular base flange with Aero emerald/aqua accent ring
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.11, 32), this.poleMat);
    base.position.set(0, 0.055, BACKBOARD_Z - 1.0);
    this.group.add(base);

    const accentRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.7, 0.032, 10, 36),
      this.baseAccentMat
    );
    accentRing.rotation.x = Math.PI / 2;
    accentRing.position.set(0, 0.11, BACKBOARD_Z - 1.0);
    this.group.add(accentRing);

    // Orbiting glossy oceanic teal/cyan glass accents flanking the elevated backboard
    const orbMatAqua = new THREE.MeshPhysicalMaterial({
      color: 0x38d6f5,
      emissive: 0x0c6ea8,
      emissiveIntensity: 0.28,
      roughness: 0.05,
      metalness: 0.15,
      clearcoat: 1.0,
    });
    const orbMatTeal = new THREE.MeshPhysicalMaterial({
      color: 0x22e0cc,
      emissive: 0x0b8085,
      emissiveIntensity: 0.28,
      roughness: 0.05,
      metalness: 0.15,
      clearcoat: 1.0,
    });
    this.extraMaterials.push(orbMatAqua, orbMatTeal);

    const deco1Geo = new THREE.SphereGeometry(0.16, 16, 12);
    const deco1 = new THREE.Mesh(deco1Geo, orbMatAqua);
    deco1.position.set(-BACKBOARD_WIDTH / 2 - 0.45, BACKBOARD_CENTER_Y + 0.85, BACKBOARD_Z + 0.15);
    this.deco1 = deco1;
    this.disposableGeos.push(deco1Geo);
    this.group.add(deco1);

    const deco2Geo = new THREE.OctahedronGeometry(0.14, 0);
    const deco2 = new THREE.Mesh(deco2Geo, orbMatTeal);
    deco2.position.set(BACKBOARD_WIDTH / 2 + 0.42, BACKBOARD_CENTER_Y + 0.55, BACKBOARD_Z + 0.12);
    this.deco2 = deco2;
    this.disposableGeos.push(deco2Geo);
    this.group.add(deco2);
  }

  private buildRim(): void {
    const rimGeo = new THREE.TorusGeometry(RIM_RADIUS, RIM_TUBE, 18, 52);
    rimGeo.rotateX(Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimGeo, this.rimMat);
    rimMesh.position.copy(HOOP_POS);
    rimMesh.castShadow = true;
    this.group.add(rimMesh);

    const glowGeo = new THREE.TorusGeometry(RIM_RADIUS + 0.09, 0.038, 10, 52);
    glowGeo.rotateX(Math.PI / 2);
    const glowMesh = new THREE.Mesh(glowGeo, this.glowRingMat);
    glowMesh.position.copy(HOOP_POS);
    this.group.add(glowMesh);

    // Metallic mounting plate + bracket arm joining rim to backboard
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.08), this.tubeMat);
    plate.position.set(HOOP_POS.x, HOOP_POS.y - 0.04, BACKBOARD_Z + 0.06);
    this.group.add(plate);

    const armLen = HOOP_POS.z - RIM_RADIUS - BACKBOARD_Z;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, armLen + 0.06), this.tubeMat);
    arm.position.set(HOOP_POS.x, HOOP_POS.y - 0.02, BACKBOARD_Z + armLen / 2 + 0.04);
    this.group.add(arm);
  }

  private buildVerletNet(): {
    lineGeo: THREE.BufferGeometry;
    accentGeo: THREE.BufferGeometry;
    knotMesh: THREE.InstancedMesh;
  } {
    this.netNodes = [];
    this.netConstraints = [];

    for (let r = 0; r < this.rows; r++) {
      const t = r / (this.rows - 1);
      const radius = RIM_RADIUS * (1 - t * 0.38) + Math.pow(t, 3) * 0.08;
      const y = HOOP_POS.y - t * this.netHeight;
      const angleOffset = (r % 2) * (Math.PI / this.cols);

      for (let c = 0; c < this.cols; c++) {
        const a = (c / this.cols) * Math.PI * 2 + angleOffset;
        const pos = new THREE.Vector3(
          HOOP_POS.x + Math.cos(a) * radius,
          y,
          HOOP_POS.z + Math.sin(a) * radius
        );
        this.netNodes.push({
          pos: pos.clone(),
          prev: pos.clone(),
          pinned: r === 0,
          col: c,
          row: r,
        });
      }
    }

    const idx = (r: number, c: number) => r * this.cols + ((c + this.cols) % this.cols);
    const addLink = (a: number, b: number) => {
      const restLen = this.netNodes[a].pos.distanceTo(this.netNodes[b].pos);
      this.netConstraints.push({ a, b, restLen });
    };

    for (let r = 0; r < this.rows - 1; r++) {
      for (let c = 0; c < this.cols; c++) {
        const curr = idx(r, c);
        if (r % 2 === 0) {
          addLink(curr, idx(r + 1, c));
          addLink(curr, idx(r + 1, c - 1));
        } else {
          addLink(curr, idx(r + 1, c));
          addLink(curr, idx(r + 1, c + 1));
        }
      }
    }

    for (let c = 0; c < this.cols; c++) {
      addLink(idx(this.rows - 1, c), idx(this.rows - 1, c + 1));
      addLink(idx(this.rows - 2, c), idx(this.rows - 2, c + 1));
    }

    const positions = new Float32Array(this.netConstraints.length * 2 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const lineMesh = new THREE.LineSegments(lineGeo, this.lineMat);
    lineMesh.renderOrder = 20;
    this.group.add(lineMesh);

    const accentPositions = new Float32Array(this.cols * 2 * 2 * 3);
    const accentGeo = new THREE.BufferGeometry();
    accentGeo.setAttribute('position', new THREE.BufferAttribute(accentPositions, 3));
    const accentMesh = new THREE.LineSegments(accentGeo, this.accentMat);
    this.group.add(accentMesh);

    const knotGeo = new THREE.SphereGeometry(0.036, 8, 8);
    const knotMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.45,
      roughness: 0.14,
    });
    this.extraMaterials.push(knotMat);
    const knotMesh = new THREE.InstancedMesh(knotGeo, knotMat, this.netNodes.length);
    this.group.add(knotMesh);
    this.netKnotMesh = knotMesh;
    this.updateKnotColors(this.theme === 'dark');

    const loopMat = new THREE.MeshBasicMaterial({ color: 0x00d9ff });
    const hookGeo = new THREE.TorusGeometry(0.044, 0.013, 6, 12);
    this.extraMaterials.push(loopMat);
    this.disposableGeos.push(hookGeo);
    for (let c = 0; c < this.cols; c++) {
      const node = this.netNodes[c];
      const hook = new THREE.Mesh(hookGeo, loopMat);
      hook.position.copy(node.pos).setY(HOOP_POS.y - 0.01);
      const a = (c / this.cols) * Math.PI * 2;
      hook.rotation.y = -a;
      this.group.add(hook);
    }

    return { lineGeo, accentGeo, knotMesh };
  }

  public triggerRimPulse(): void {
    this.rimPulse.value = 1.0;
  }

  public interactWithBody(pos: THREE.Vector3, vel: THREE.Vector3, radius: number): boolean {
    let touched = false;
    const contactR = radius + 0.09;

    for (let i = 0; i < this.netNodes.length; i++) {
      const node = this.netNodes[i];
      if (node.pinned) continue;

      this.tempDelta.subVectors(node.pos, pos);
      const distSq = this.tempDelta.lengthSq();
      if (distSq < contactR * contactR && distSq > 0.00001) {
        touched = true;
        const dist = Math.sqrt(distSq);
        const push = Math.min(0.16, (contactR - dist) * 0.45);
        this.tempDelta.multiplyScalar(1 / dist);
        node.pos.addScaledVector(this.tempDelta, push);
        const ix = THREE.MathUtils.clamp(-vel.x * 0.0022, -0.025, 0.025);
        const iy = THREE.MathUtils.clamp(-vel.y * 0.0018, -0.015, 0.022);
        const iz = THREE.MathUtils.clamp(-vel.z * 0.0022, -0.025, 0.025);
        node.prev.x += ix;
        node.prev.y += iy;
        node.prev.z += iz;
        if (node.pos.y > HOOP_POS.y - 0.03) {
          node.pos.y = HOOP_POS.y - 0.03;
          node.prev.y = Math.max(node.prev.y, node.pos.y);
        }
      }
    }
    return touched;
  }

  public update(dt: number): void {
    this.time += dt;
    const clampedDt = Math.min(dt, 0.032);

    if (this.deco1) {
      this.deco1.position.y = BACKBOARD_CENTER_Y + 0.85 + Math.sin(this.time * 1.9) * 0.12;
      this.deco1.rotation.y = this.time * 0.9;
    }
    if (this.deco2) {
      this.deco2.position.y = BACKBOARD_CENTER_Y + 0.55 + Math.cos(this.time * 2.2) * 0.09;
      this.deco2.rotation.y = -this.time * 1.25;
      this.deco2.rotation.z = Math.cos(this.time * 0.8) * 0.25;
    }

    if (this.rimPulse.value > 0) {
      this.rimPulse.value = Math.max(0, this.rimPulse.value - clampedDt * 2.1);
      this.glowRingMat.opacity = this.rimPulse.value * 0.92;
      this.rimMat.emissiveIntensity =
        (this.theme === 'dark' ? 0.42 : 0.22) + this.rimPulse.value * 0.85;
    }

    const gravity = -11.5 * clampedDt * clampedDt;
    const damping = 0.968;
    const breezeX = Math.sin(this.time * 1.1) * 0.00075;
    const breezeZ = Math.cos(this.time * 0.85) * 0.00055;

    const maxStep = 0.085;
    for (let i = 0; i < this.netNodes.length; i++) {
      const node = this.netNodes[i];
      if (node.pinned) continue;

      const vx = THREE.MathUtils.clamp((node.pos.x - node.prev.x) * damping, -maxStep, maxStep);
      const vy = THREE.MathUtils.clamp((node.pos.y - node.prev.y) * damping, -maxStep, maxStep);
      const vz = THREE.MathUtils.clamp((node.pos.z - node.prev.z) * damping, -maxStep, maxStep);

      node.prev.copy(node.pos);
      node.pos.x += vx + breezeX;
      node.pos.y += vy + gravity;
      node.pos.z += vz + breezeZ;
    }

    const maxY = HOOP_POS.y - 0.03;
    const minY = HOOP_POS.y - this.netHeight - 0.35;
    for (let iter = 0; iter < 5; iter++) {
      for (let i = 0; i < this.netConstraints.length; i++) {
        const link = this.netConstraints[i];
        const a = this.netNodes[link.a];
        const b = this.netNodes[link.b];
        this.tempDelta.subVectors(b.pos, a.pos);
        const dist = this.tempDelta.length();
        if (dist < 0.0001) continue;
        const diff = (dist - link.restLen) / dist;

        if (a.pinned && !b.pinned) {
          b.pos.addScaledVector(this.tempDelta, -diff);
        } else if (!a.pinned && b.pinned) {
          a.pos.addScaledVector(this.tempDelta, diff);
        } else if (!a.pinned && !b.pinned) {
          a.pos.addScaledVector(this.tempDelta, diff * 0.5);
          b.pos.addScaledVector(this.tempDelta, -diff * 0.5);
        }
      }
      for (let i = 0; i < this.netNodes.length; i++) {
        const node = this.netNodes[i];
        if (node.pinned) continue;
        if (node.pos.y > maxY) node.pos.y = maxY;
        else if (node.pos.y < minY) node.pos.y = minY;
      }
    }

    const lineAttr = this.netLineGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.netConstraints.length; i++) {
      const link = this.netConstraints[i];
      this.tempA.copy(this.netNodes[link.a].pos);
      this.tempB.copy(this.netNodes[link.b].pos);
      lineAttr.setXYZ(i * 2, this.tempA.x, this.tempA.y, this.tempA.z);
      lineAttr.setXYZ(i * 2 + 1, this.tempB.x, this.tempB.y, this.tempB.z);
    }
    lineAttr.needsUpdate = true;

    const accAttr = this.netAccentGeo.attributes.position as THREE.BufferAttribute;
    let accIdx = 0;
    const rowsToHighlight = [1, this.rows - 1];
    for (const r of rowsToHighlight) {
      for (let c = 0; c < this.cols; c++) {
        const a = this.netNodes[r * this.cols + c].pos;
        const b = this.netNodes[r * this.cols + ((c + 1) % this.cols)].pos;
        accAttr.setXYZ(accIdx++, a.x, a.y, a.z);
        accAttr.setXYZ(accIdx++, b.x, b.y, b.z);
      }
    }
    accAttr.needsUpdate = true;

    for (let i = 0; i < this.netNodes.length; i++) {
      const node = this.netNodes[i];
      const s = node.row === this.rows - 1 ? 1.28 : 0.94;
      this.knotMatrix.makeTranslation(node.pos.x, node.pos.y, node.pos.z);
      this.tempScale.set(s, s, s);
      this.knotMatrix.scale(this.tempScale);
      this.netKnotMesh.setMatrixAt(i, this.knotMatrix);
    }
    this.netKnotMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    if (this.currentBoardTex) this.currentBoardTex.dispose();
    this.netLineGeo.dispose();
    this.netAccentGeo.dispose();
    this.netKnotMesh.geometry.dispose();
    this.rimMat.dispose();
    this.glowRingMat.dispose();
    this.boardFrontMat.dispose();
    this.boardEdgeMat.dispose();
    this.tubeMat.dispose();
    this.poleMat.dispose();
    this.baseAccentMat.dispose();
    this.lineMat.dispose();
    this.accentMat.dispose();
    this.extraMaterials.forEach((m) => m.dispose());
    const disposedGeos = new Set<THREE.BufferGeometry>([
      this.netLineGeo,
      this.netAccentGeo,
      this.netKnotMesh.geometry,
      ...this.disposableGeos,
    ]);
    disposedGeos.forEach((g) => g.dispose());
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
    });
  }
}
