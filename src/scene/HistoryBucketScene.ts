import * as THREE from 'three';
import { sound } from '../sound';
import { HistoryEntry, ThemeMode } from '../types';
import { createAeroEnvTexture } from './aeroEnv';
import { createJellyObject, JellyVisual } from './jellyGeometry';

const GRAVITY = -17.5;
const BUCKET_BOTTOM_Y = 0.24;
const BUCKET_HEIGHT = 3.2;
const BUCKET_R_BOTTOM = 1.48;
const BUCKET_R_TOP = 1.98;
const ITEM_SCALE = 0.84;
const ITEM_RADIUS = 0.42;

function bucketInnerRadiusAt(y: number): number {
  const t = THREE.MathUtils.clamp((y - BUCKET_BOTTOM_Y) / BUCKET_HEIGHT, 0, 1);
  return THREE.MathUtils.lerp(BUCKET_R_BOTTOM, BUCKET_R_TOP, t) - 0.08;
}

interface BucketItem {
  entry: HistoryEntry;
  visual: JellyVisual;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  releaseTime: number;
  released: boolean;
  squash: number;
  squashVel: number;
  wobbleBoost: number;
  plopped: boolean;
  hoverScale: number;
}

export interface HistoryBucketCallbacks {
  onSelectEntry?: (entryId: string | null) => void;
}

export class HistoryBucketScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private bucketGroup = new THREE.Group();
  private callbacks: HistoryBucketCallbacks;

  private items: BucketItem[] = [];
  private selectedId: string | null = null;
  private hoveredId: string | null = null;

  // Theme handles
  private theme: ThemeMode;
  private aeroEnvHandle: { envMap: THREE.Texture; bgTexture: THREE.CanvasTexture; dispose: () => void } | null = null;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private glassOuterMat!: THREE.MeshPhysicalMaterial;
  private glassInnerMat!: THREE.MeshPhysicalMaterial;
  private rimMat!: THREE.MeshPhysicalMaterial;
  private chromeMat!: THREE.MeshStandardMaterial;
  private floorDiscMat!: THREE.MeshBasicMaterial;
  private floorDiscTex: THREE.CanvasTexture | null = null;
  private labelMat!: THREE.MeshBasicMaterial;
  private labelTex: THREE.CanvasTexture | null = null;

  // Orbit interaction
  private orbitYaw = 0.28;
  private orbitPitch = 0.26;
  private targetYaw = 0.28;
  private targetPitch = 0.26;
  private isOrbiting = false;
  private activePointerId: number | null = null;
  private dragDist = 0;
  private lastPointer = new THREE.Vector2();
  private pointerNdc = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();

  // Loop
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private pourClock = 0;
  private disposed = false;
  private paused = false;
  private extraMaterials: THREE.Material[] = [];

  constructor(
    container: HTMLElement,
    callbacks: HistoryBucketCallbacks,
    initialTheme: ThemeMode = 'light'
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.theme = initialTheme;

    this.scene = new THREE.Scene();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 60);

    const isMobile = w < 900;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    container.appendChild(this.renderer.domElement);

    this.setupLights();
    this.buildTransparentBucket();
    this.scene.add(this.bucketGroup);
    this.applyTheme(initialTheme);

    this.bindEvents();
    this.lastTime = performance.now();
    this.animate(this.lastTime);
  }

  private setupLights(): void {
    this.hemiLight = new THREE.HemisphereLight(0xe4f8ff, 0x0c4a66, 1.35);
    this.scene.add(this.hemiLight);

    const shadowRes = window.innerWidth < 900 ? 512 : 1024;
    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.65);
    this.keyLight.position.set(5.5, 9.5, 7);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x3be0d6, 0.98);
    this.rimLight.position.set(-6, 4.5, -4);
    this.scene.add(this.rimLight);
  }

  private renderFloorTexture(theme: ThemeMode): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const rg = ctx.createRadialGradient(256, 256, 25, 256, 256, 210);
    if (theme === 'light') {
      rg.addColorStop(0, 'rgba(18, 128, 158, 0.16)');
      rg.addColorStop(0.55, 'rgba(56, 198, 214, 0.08)');
      rg.addColorStop(1, 'rgba(56, 198, 214, 0)');
    } else {
      rg.addColorStop(0, 'rgba(18, 152, 184, 0.24)');
      rg.addColorStop(0.55, 'rgba(16, 192, 186, 0.1)');
      rg.addColorStop(1, 'rgba(16, 192, 186, 0)');
    }
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 512, 512);

    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  private renderLabelTexture(theme: ThemeMode): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 256);

    // Etched vertical level graduation marks like a sleek clear Aero beaker/bin
    ctx.strokeStyle = theme === 'light' ? 'rgba(255,255,255,0.72)' : 'rgba(130, 232, 255, 0.65)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const y = 52 + i * 38;
      const w = i % 2 === 0 ? 44 : 26;
      ctx.beginPath();
      ctx.moveTo(42, y);
      ctx.lineTo(42 + w, y);
      ctx.stroke();
    }

    // Minimal frosted Vista pill decal etched on glass front
    ctx.fillStyle = theme === 'light' ? 'rgba(255, 255, 255, 0.34)' : 'rgba(8, 38, 86, 0.42)';
    ctx.strokeStyle = theme === 'light' ? 'rgba(255, 255, 255, 0.8)' : 'rgba(66, 224, 255, 0.68)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(144, 152, 224, 52, 26);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme === 'light' ? '#0a3d7a' : '#d6f7ff';
    ctx.font = 'bold 20px "IBM Plex Mono", "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HISTORY.BIN // 3D', 256, 185);

    // Vertical glossy Aero reflection highlight strip
    const shine = ctx.createLinearGradient(356, 0, 412, 0);
    shine.addColorStop(0, 'rgba(255,255,255,0)');
    shine.addColorStop(0.5, theme === 'light' ? 'rgba(255,255,255,0.34)' : 'rgba(140,235,255,0.2)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine;
    ctx.fillRect(356, 0, 56, 256);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildTransparentBucket(): void {
    // 1) Floor glow halo disc
    this.floorDiscMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    const floorDisc = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), this.floorDiscMat);
    floorDisc.rotation.x = -Math.PI / 2;
    floorDisc.position.y = 0.01;
    this.bucketGroup.add(floorDisc);

    // Shadow catcher floor
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.1, color: 0x03263d });
    this.extraMaterials.push(shadowFloorMat);
    const shadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      shadowFloorMat
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.receiveShadow = true;
    this.bucketGroup.add(shadowFloor);

    // 2) Crystal-clear tapered glass wall profile
    const wallPts = [
      new THREE.Vector2(0.0, 0.12),
      new THREE.Vector2(BUCKET_R_BOTTOM - 0.12, 0.12),
      new THREE.Vector2(BUCKET_R_BOTTOM, 0.28),
      new THREE.Vector2(BUCKET_R_TOP, BUCKET_BOTTOM_Y + BUCKET_HEIGHT),
    ];
    const wallGeo = new THREE.LatheGeometry(wallPts, 44);

    // Inner wall (rendered first behind jellies so jellies clearly sit INSIDE the bucket!)
    this.glassInnerMat = new THREE.MeshPhysicalMaterial({
      color: 0xaee6ff,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.14,
      side: THREE.BackSide,
      depthWrite: false,
      envMapIntensity: 1.2,
    });
    const innerMesh = new THREE.Mesh(wallGeo, this.glassInnerMat);
    innerMesh.renderOrder = 1;
    this.bucketGroup.add(innerMesh);

    // Thick clear acrylic bottom slab
    const baseGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9ce0ff,
      roughness: 0.06,
      metalness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.extraMaterials.push(baseGlassMat);
    const baseGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(BUCKET_R_BOTTOM - 0.03, BUCKET_R_BOTTOM - 0.08, 0.2, 40),
      baseGlassMat
    );
    baseGlass.position.y = 0.12;
    baseGlass.renderOrder = 2;
    this.bucketGroup.add(baseGlass);

    // Outer glass wall (rendered AFTER jellies with low opacity + razor-sharp clearcoat highlights!)
    this.glassOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff6ff,
      roughness: 0.04,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      reflectivity: 1.0,
      transparent: true,
      opacity: 0.22,
      side: THREE.FrontSide,
      depthWrite: false,
      envMapIntensity: 1.8,
    });
    const outerMesh = new THREE.Mesh(wallGeo, this.glassOuterMat);
    outerMesh.renderOrder = 18;
    this.bucketGroup.add(outerMesh);

    // Etched front curved label cylinder
    this.labelMat = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const labelGeo = new THREE.CylinderGeometry(
      BUCKET_R_TOP - 0.02,
      BUCKET_R_BOTTOM + 0.02,
      BUCKET_HEIGHT * 0.92,
      42,
      1,
      true,
      -Math.PI * 0.34,
      Math.PI * 0.68
    );
    const labelMesh = new THREE.Mesh(labelGeo, this.labelMat);
    labelMesh.position.y = BUCKET_BOTTOM_Y + BUCKET_HEIGHT * 0.48;
    labelMesh.renderOrder = 19;
    this.bucketGroup.add(labelMesh);

    // 3) Thick glossy rolled acrylic top rim lip
    this.rimMat = new THREE.MeshPhysicalMaterial({
      color: 0x38d0ff,
      emissive: 0x0088e6,
      emissiveIntensity: 0.18,
      roughness: 0.06,
      metalness: 0.22,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.78,
    });
    const rimGeo = new THREE.TorusGeometry(BUCKET_R_TOP, 0.088, 16, 60);
    rimGeo.rotateX(Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimGeo, this.rimMat);
    rimMesh.position.y = BUCKET_BOTTOM_Y + BUCKET_HEIGHT;
    rimMesh.renderOrder = 20;
    this.bucketGroup.add(rimMesh);

    // Bottom chrome accent hoop ring
    this.chromeMat = new THREE.MeshStandardMaterial({
      color: 0xdff2ff,
      metalness: 0.92,
      roughness: 0.12,
    });
    const footRingGeo = new THREE.TorusGeometry(BUCKET_R_BOTTOM, 0.045, 12, 52);
    footRingGeo.rotateX(Math.PI / 2);
    const footRing = new THREE.Mesh(footRingGeo, this.chromeMat);
    footRing.position.y = 0.22;
    this.bucketGroup.add(footRing);

    // 4) Iconic curved chrome bucket bail handle resting casually forward-upward
    const lugY = BUCKET_BOTTOM_Y + BUCKET_HEIGHT - 0.14;
    const lugR = BUCKET_R_TOP + 0.04;
    [-1, 1].forEach((side) => {
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 16), this.chromeMat);
      lug.rotation.z = Math.PI / 2;
      lug.position.set(side * lugR, lugY, 0);
      this.bucketGroup.add(lug);

      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), this.rimMat);
      cap.position.set(side * (lugR + 0.07), lugY, 0);
      this.bucketGroup.add(cap);
    });

    // Arched handle slightly tilted back so the front view of the jellies is 100% unobstructed!
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-lugR - 0.05, lugY, 0),
      new THREE.Vector3(-lugR - 0.06, lugY + 0.68, -0.58),
      new THREE.Vector3(0, lugY + 1.05, -0.92),
      new THREE.Vector3(lugR + 0.06, lugY + 0.68, -0.58),
      new THREE.Vector3(lugR + 0.05, lugY, 0),
    ]);
    const handle = new THREE.Mesh(
      new THREE.TubeGeometry(handleCurve, 32, 0.048, 12, false),
      this.chromeMat
    );
    this.bucketGroup.add(handle);

    // Glossy aqua grip sleeve at top center of handle
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.72, 16),
      this.rimMat
    );
    grip.rotation.z = Math.PI / 2;
    grip.position.set(0, lugY + 1.05, -0.92);
    this.bucketGroup.add(grip);
  }

  public setTheme(theme: ThemeMode): void {
    if (this.theme === theme) return;
    this.applyTheme(theme);
  }

  private applyTheme(theme: ThemeMode): void {
    this.theme = theme;
    if (this.aeroEnvHandle) this.aeroEnvHandle.dispose();
    this.aeroEnvHandle = createAeroEnvTexture(this.renderer, theme);
    this.scene.environment = this.aeroEnvHandle.envMap;
    this.scene.background = this.aeroEnvHandle.bgTexture;

    if (this.floorDiscTex) this.floorDiscTex.dispose();
    this.floorDiscTex = this.renderFloorTexture(theme);
    this.floorDiscMat.map = this.floorDiscTex;
    this.floorDiscMat.needsUpdate = true;

    if (this.labelTex) this.labelTex.dispose();
    this.labelTex = this.renderLabelTexture(theme);
    this.labelMat.map = this.labelTex;
    this.labelMat.needsUpdate = true;

    if (theme === 'light') {
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0xb0d3e0);
      this.hemiLight.intensity = 1.48;
      this.keyLight.intensity = 1.38;
      this.rimLight.color.setHex(0x7ad4e6);
      this.glassOuterMat.color.setHex(0x8ecbe0);
      this.glassOuterMat.opacity = 0.28;
      this.glassInnerMat.color.setHex(0x64b8d1);
      this.glassInnerMat.opacity = 0.16;
      this.rimMat.color.setHex(0x0daeb0);
      this.rimMat.emissive.setHex(0x066e7d);
      this.rimMat.emissiveIntensity = 0.16;
      this.chromeMat.color.setHex(0x9abfd4);
      this.renderer.toneMappingExposure = 1.04;
    } else if (theme === 'sunset') {
      this.hemiLight.color.setHex(0xffe8d6);
      this.hemiLight.groundColor.setHex(0xa8647d);
      this.hemiLight.intensity = 1.38;
      this.keyLight.intensity = 1.42;
      this.rimLight.color.setHex(0xffb596);
      this.glassOuterMat.color.setHex(0xf2b6b0);
      this.glassOuterMat.opacity = 0.28;
      this.glassInnerMat.color.setHex(0xb86882);
      this.glassInnerMat.opacity = 0.16;
      this.rimMat.color.setHex(0xe85a4f);
      this.rimMat.emissive.setHex(0x9e2c3e);
      this.rimMat.emissiveIntensity = 0.2;
      this.chromeMat.color.setHex(0xdcb4b0);
      this.renderer.toneMappingExposure = 1.06;
    } else if (theme === 'forest') {
      this.hemiLight.color.setHex(0xf2fbf5);
      this.hemiLight.groundColor.setHex(0x6ea384);
      this.hemiLight.intensity = 1.44;
      this.keyLight.intensity = 1.36;
      this.rimLight.color.setHex(0x7be0b0);
      this.glassOuterMat.color.setHex(0x88cfb0);
      this.glassOuterMat.opacity = 0.28;
      this.glassInnerMat.color.setHex(0x529e7e);
      this.glassInnerMat.opacity = 0.16;
      this.rimMat.color.setHex(0x27996e);
      this.rimMat.emissive.setHex(0x135940);
      this.rimMat.emissiveIntensity = 0.18;
      this.chromeMat.color.setHex(0x92bfa8);
      this.renderer.toneMappingExposure = 1.05;
    } else {
      this.hemiLight.color.setHex(0x2876b5);
      this.hemiLight.groundColor.setHex(0x04182c);
      this.hemiLight.intensity = 0.98;
      this.keyLight.intensity = 1.34;
      this.rimLight.color.setHex(0x32c8f0);
      this.glassOuterMat.color.setHex(0x68cee8);
      this.glassOuterMat.opacity = 0.22;
      this.glassInnerMat.color.setHex(0x0a4264);
      this.glassInnerMat.opacity = 0.18;
      this.rimMat.color.setHex(0x28e8dc);
      this.rimMat.emissive.setHex(0x0ca6b5);
      this.rimMat.emissiveIntensity = 0.42;
      this.chromeMat.color.setHex(0x7ab8d9);
      this.renderer.toneMappingExposure = 1.12;
    }
  }

  public setEntries(entries: HistoryEntry[], replayPour = false): void {
    // Limit physics items to latest 32 for silky 60fps piling
    const capped = entries.slice(-32);
    const prevIds = new Set(this.items.map((it) => it.entry.id));

    if (replayPour) {
      this.clearItems();
      this.pourClock = 0;
    } else {
      // Remove deleted entries
      const keepIds = new Set(capped.map((e) => e.id));
      for (let i = this.items.length - 1; i >= 0; i--) {
        if (!keepIds.has(this.items[i].entry.id)) {
          this.removeItemAt(i);
        }
      }
    }

    let staggerIdx = 0;
    capped.forEach((entry) => {
      if (!replayPour && prevIds.has(entry.id)) return;
      const visual = createJellyObject(entry.shape, entry.color, entry.material, entry.isReward);
      visual.root.scale.setScalar(ITEM_SCALE);
      visual.root.visible = false;
      this.scene.add(visual.root);

      const angle = Math.random() * Math.PI * 2;
      const rad = Math.random() * 0.95;
      const startPos = new THREE.Vector3(
        Math.cos(angle) * rad,
        BUCKET_BOTTOM_Y + BUCKET_HEIGHT + 1.85 + Math.random() * 0.6,
        Math.sin(angle) * rad
      );
      visual.root.position.copy(startPos);

      this.items.push({
        entry,
        visual,
        pos: startPos,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, -1.2, (Math.random() - 0.5) * 1.2),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.5) * 6,
          (Math.random() - 0.5) * 6
        ),
        releaseTime: this.pourClock + staggerIdx * (replayPour ? 0.12 : 0.08),
        released: false,
        squash: 0,
        squashVel: 0,
        wobbleBoost: 0.7,
        plopped: false,
        hoverScale: 1,
      });
      staggerIdx++;
    });
  }

  public replayPour(): void {
    const entries = this.items.map((i) => i.entry);
    this.setEntries(entries, true);
  }

  public setSelectedEntryId(id: string | null): void {
    this.selectedId = id;
  }

  private removeItemAt(idx: number): void {
    const it = this.items[idx];
    this.scene.remove(it.visual.root);
    it.visual.dispose();
    this.items.splice(idx, 1);
  }

  private clearItems(): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      this.removeItemAt(i);
    }
  }

  private stepPhysics(dt: number): void {
    const subSteps = 3;
    const h = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      // Gravity & bucket wall/floor collision
      for (const it of this.items) {
        if (!it.released) continue;

        it.vel.y += GRAVITY * h;
        it.pos.addScaledVector(it.vel, h);

        it.visual.bodyGroup.rotation.x += it.rotVel.x * h;
        it.visual.bodyGroup.rotation.y += it.rotVel.y * h;
        it.visual.bodyGroup.rotation.z += it.rotVel.z * h;

        // Bucket floor collision
        const floorY = BUCKET_BOTTOM_Y + ITEM_RADIUS;
        if (it.pos.y < floorY) {
          it.pos.y = floorY;
          if (Math.abs(it.vel.y) > 0.9) {
            it.squash = -Math.min(0.28, Math.abs(it.vel.y) * 0.03);
            it.wobbleBoost = Math.min(1, Math.abs(it.vel.y) * 0.14);
            if (!it.plopped) {
              it.plopped = true;
              sound.playPlop(0.85 + Math.random() * 0.35);
            }
          }
          it.vel.y = Math.abs(it.vel.y) * 0.32;
          it.vel.x *= 0.84;
          it.vel.z *= 0.84;
          it.rotVel.multiplyScalar(0.84);
        }

        // Tapered bucket inner wall constraint
        const maxR = bucketInnerRadiusAt(it.pos.y) - ITEM_RADIUS;
        const r = Math.hypot(it.pos.x, it.pos.z);
        if (r > maxR && r > 0.0001) {
          const nx = it.pos.x / r;
          const nz = it.pos.z / r;
          it.pos.x = nx * maxR;
          it.pos.z = nz * maxR;
          const vn = it.vel.x * nx + it.vel.z * nz;
          if (vn > 0) {
            it.vel.x -= 1.38 * vn * nx;
            it.vel.z -= 1.38 * vn * nz;
            it.vel.x *= 0.9;
            it.vel.z *= 0.9;
            it.wobbleBoost = Math.min(1, it.wobbleBoost + 0.18);
          }
        }
      }

      // Soft sphere-to-sphere jelly piling collisions!
      const minDist = ITEM_RADIUS * 1.92;
      const minDistSq = minDist * minDist;
      for (let i = 0; i < this.items.length; i++) {
        const a = this.items[i];
        if (!a.released) continue;
        for (let j = i + 1; j < this.items.length; j++) {
          const b = this.items[j];
          if (!b.released) continue;

          const dx = b.pos.x - a.pos.x;
          const dy = b.pos.y - a.pos.y;
          const dz = b.pos.z - a.pos.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < minDistSq && dSq > 0.00001) {
            const dist = Math.sqrt(dSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const nz = dz / dist;
            const overlap = (minDist - dist) * 0.5;

            a.pos.x -= nx * overlap;
            a.pos.y -= ny * overlap;
            a.pos.z -= nz * overlap;
            b.pos.x += nx * overlap;
            b.pos.y += ny * overlap;
            b.pos.z += nz * overlap;

            const rvx = b.vel.x - a.vel.x;
            const rvy = b.vel.y - a.vel.y;
            const rvz = b.vel.z - a.vel.z;
            const vn = rvx * nx + rvy * ny + rvz * nz;
            if (vn < 0) {
              const imp = -0.62 * vn;
              a.vel.x -= imp * nx;
              a.vel.y -= imp * ny;
              a.vel.z -= imp * nz;
              b.vel.x += imp * nx;
              b.vel.y += imp * ny;
              b.vel.z += imp * nz;
              if (Math.abs(vn) > 1.8) {
                a.wobbleBoost = Math.min(1, a.wobbleBoost + 0.25);
                b.wobbleBoost = Math.min(1, b.wobbleBoost + 0.25);
                if (!a.plopped) {
                  a.plopped = true;
                  sound.playPlop(0.95 + Math.random() * 0.35);
                }
              }
            }
            // Extra settle damping so the jelly pile rests calmly inside the bucket
            a.vel.multiplyScalar(0.992);
            b.vel.multiplyScalar(0.992);
            a.rotVel.multiplyScalar(0.985);
            b.rotVel.multiplyScalar(0.985);
          }
        }
      }
    }
  }

  private pickItem(): BucketItem | null {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const ray = this.raycaster.ray;
    let best: BucketItem | null = null;
    let bestDist = Infinity;

    for (const it of this.items) {
      if (!it.released) continue;
      if (ray.distanceToPoint(it.pos) < ITEM_RADIUS * 1.18) {
        const camDist = it.pos.distanceTo(this.camera.position);
        if (camDist < bestDist) {
          bestDist = camDist;
          best = it;
        }
      }
    }
    return best;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerCancel);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.paused = true;
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    } else if (!this.disposed) {
      this.paused = false;
      this.lastTime = performance.now();
      if (!this.rafId) {
        this.rafId = requestAnimationFrame(this.animate);
      }
    }
  };

  private onWindowBlur = (): void => {
    this.isOrbiting = false;
    this.activePointerId = null;
    this.renderer.domElement.style.cursor = 'grab';
  };

  private updateNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.isOrbiting) return;
    this.isOrbiting = true;
    this.activePointerId = e.pointerId;
    this.dragDist = 0;
    this.lastPointer.set(e.clientX, e.clientY);
    this.updateNdc(e);
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.isOrbiting && this.activePointerId !== null && e.pointerId !== this.activePointerId) {
      return;
    }
    this.updateNdc(e);
    if (this.isOrbiting) {
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.dragDist += Math.hypot(dx, dy);
      this.lastPointer.set(e.clientX, e.clientY);
      this.targetYaw -= dx * 0.0085;
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0065, 0.06, 0.85);
      return;
    }

    if (e.pointerType === 'mouse') {
      const hit = this.pickItem();
      this.hoveredId = hit ? hit.entry.id : null;
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.isOrbiting = false;
    this.activePointerId = null;
    this.renderer.domElement.style.cursor = 'grab';
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    if (this.isOrbiting && this.dragDist < 8) {
      this.updateNdc(e);
      const hit = this.pickItem();
      if (hit) {
        sound.playGrab();
        hit.wobbleBoost = 1.0;
        hit.squash = 0.24;
        this.callbacks.onSelectEntry?.(hit.entry.id);
      } else {
        this.callbacks.onSelectEntry?.(null);
      }
    }
    this.isOrbiting = false;
    this.activePointerId = null;
    this.renderer.domElement.style.cursor = 'grab';
  };

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 900 ? 1.5 : 2));
    this.renderer.setSize(w, h);
  };

  private animate = (now: number): void => {
    if (this.disposed || this.paused) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;
    this.pourClock += dt;

    // Release staggered pouring jellies
    for (const it of this.items) {
      if (!it.released && this.pourClock >= it.releaseTime) {
        it.released = true;
        it.visual.root.visible = true;
      }
    }

    this.stepPhysics(dt);

    // Update jiggle + highlight
    for (const it of this.items) {
      if (!it.released) continue;
      it.wobbleBoost = Math.max(0, it.wobbleBoost - dt * 1.6);
      it.visual.updateJiggle(this.elapsed, it.wobbleBoost);

      const isHl = it.entry.id === this.selectedId || it.entry.id === this.hoveredId;
      it.hoverScale += ((isHl ? 1.18 : 1.0) - it.hoverScale) * Math.min(1, dt * 12);
      it.visual.uniforms.uHighlight.value +=
        ((isHl ? 1.0 : 0.0) - it.visual.uniforms.uHighlight.value) * Math.min(1, dt * 10);

      const k = 155;
      const damp = 8.4;
      it.squashVel += (-k * it.squash - damp * it.squashVel) * dt;
      it.squash += it.squashVel * dt;

      const s = ITEM_SCALE * it.hoverScale;
      const sy = Math.max(0.55, s * (1 + it.squash));
      const sxz = Math.max(0.55, s * (1 - it.squash * 0.52));
      it.visual.root.scale.set(sxz, sy, sxz);
      it.visual.root.position.copy(it.pos);
    }

    // Gentle idle turntable drift when not dragging
    if (!this.isOrbiting) {
      this.targetYaw += dt * 0.09;
    }
    this.orbitYaw += (this.targetYaw - this.orbitYaw) * Math.min(1, dt * 7);
    this.orbitPitch += (this.targetPitch - this.orbitPitch) * Math.min(1, dt * 7);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    const isMobile = w < 900;
    const portraitFactor = isMobile ? Math.max(0, 1.0 - aspect) : 0;

    // On mobile portrait, pull back and center bucket cleanly between top HUD and replay button
    const dist = isMobile ? 14.8 + portraitFactor * 6.8 : w < 1160 ? 9.4 : 8.8;
    const targetY = isMobile ? -0.1 - portraitFactor * 0.25 : 1.95;
    const rightShift = isMobile ? 0 : w < 1160 ? 1.15 : 1.35;

    this.camera.position.set(
      Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * dist,
      targetY + Math.sin(this.orbitPitch) * dist + (isMobile ? 0.55 : 0),
      Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * dist
    );
    // Shift camera target slightly to compensate for right-side history window on desktop
    const camRight = rightShift;
    const lookX = Math.cos(this.orbitYaw) * camRight;
    const lookZ = -Math.sin(this.orbitYaw) * camRight;
    this.camera.position.x += lookX;
    this.camera.position.z += lookZ;
    this.camera.lookAt(lookX, targetY, lookZ);

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerCancel);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    this.clearItems();
    const disposedGeos = new Set<THREE.BufferGeometry>();
    this.bucketGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
    });
    this.extraMaterials.forEach((m) => m.dispose());
    if (this.aeroEnvHandle) this.aeroEnvHandle.dispose();
    if (this.floorDiscTex) this.floorDiscTex.dispose();
    if (this.labelTex) this.labelTex.dispose();
    this.glassOuterMat.dispose();
    this.glassInnerMat.dispose();
    this.rimMat.dispose();
    this.chromeMat.dispose();
    this.floorDiscMat.dispose();
    this.labelMat.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
