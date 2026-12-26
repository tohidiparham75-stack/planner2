import * as THREE from 'three';
import { JELLY_PALETTE, normalizeColorId, normalizeMaterialId } from '../palette';
import { sound } from '../sound';
import { JellyColorId, JellyMaterialId, LaunchableJelly, ScoreEvent, ShapeKind, ThemeMode } from '../types';
import { createAeroEnvTexture } from './aeroEnv';
import {
  AeroPool,
  POOL_CENTER_X,
  POOL_CENTER_Z,
  POOL_FLOOR_Y,
  POOL_INNER_RADIUS,
  POOL_OUTER_RADIUS,
  POOL_RIM_HEIGHT,
} from './AeroPool';
import { createJellyObject, JELLY_RADIUS, JellyVisual } from './jellyGeometry';
import {
  BACKBOARD_CENTER_Y,
  BACKBOARD_HEIGHT,
  BACKBOARD_WIDTH,
  BACKBOARD_Z,
  HOOP_POS,
  RIM_RADIUS,
  RIM_TUBE,
  Y2KBasketballHoop,
} from './hoop';

const GRAVITY = -18.5;
const MAX_VISIBLE_DOCK = 8;
const MAX_POOL_JELLIES = 22;
const POOL_JELLY_SCALE = 0.78;

interface ActiveJelly {
  id: string;
  shape: ShapeKind;
  color: JellyColorId;
  material?: JellyMaterialId;
  isReward?: boolean;
  taskId?: string;
  visual: JellyVisual;
  state: 'dock' | 'dragging' | 'flying' | 'settling' | 'pool' | 'wind';
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  dockPos: THREE.Vector3;
  bobSeed: number;
  squash: number;
  squashVel: number;
  wobbleBoost: number;
  rimHit: boolean;
  backboardHit: boolean;
  poleHitCooldown: number;
  scored: boolean;
  groundBounced: boolean;
  groundTime: number;
  poolTime: number;
  poolSeed: number;
  poolScale: number;
  poolRetiring: boolean;
  windTime: number;
  windSpeed: number;
  windDir: THREE.Vector3;
  windSeed: number;
  prevY: number;
  lifeAfterSettle: number;
  hoverScale: number;
}

interface WindWisp {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScaleX: number;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface HoopSceneCallbacks {
  onScore: (event: ScoreEvent) => void;
  onSelectPlushie?: (taskId: string | undefined) => void;
}

export class HoopScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hoop: Y2KBasketballHoop;
  private pool: AeroPool;
  private callbacks: HoopSceneCallbacks;

  private jellies: ActiveJelly[] = [];
  private particles: BurstParticle[] = [];
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private mouseParallax = new THREE.Vector2();

  // Theme visuals
  private theme: ThemeMode;
  private aeroEnvHandle: { envMap: THREE.Texture; bgTexture: THREE.CanvasTexture; dispose: () => void } | null = null;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLeftLight!: THREE.DirectionalLight;
  private rimRightLight!: THREE.DirectionalLight;
  private shadowFloor!: THREE.Mesh;
  private shadowFloorMat!: THREE.ShadowMaterial;

  // Trajectory preview dots (dual-layer high-contrast core + outline)
  private arcDots: THREE.Mesh[] = [];
  private arcOutlines: THREE.Mesh[] = [];
  private arcReticle!: THREE.Mesh;
  private arcReticleOutline!: THREE.Mesh;
  private arcGroup = new THREE.Group();

  // Subtle wind streak wisps spawned when gusts carry landed jellies away
  private windWisps: WindWisp[] = [];
  private windWispGeo = new THREE.BoxGeometry(1.0, 0.022, 0.022);

  // Reusable temp vectors for capsule collision (zero GC)
  private segAB = new THREE.Vector3();
  private segAP = new THREE.Vector3();
  private segClosest = new THREE.Vector3();
  private unitX = new THREE.Vector3(1, 0, 0);
  private tempVec = new THREE.Vector3();

  // Drag aiming state
  private draggingJelly: ActiveJelly | null = null;
  private activePointerId: number | null = null;
  private dragStartScreen = new THREE.Vector2();
  private dragStartPos = new THREE.Vector3();
  private launchVelocity = new THREE.Vector3();
  private hoveredJellyId: string | null = null;
  private selectedTaskId: string | null = null;
  private lastDockItems: LaunchableJelly[] = [];

  // Camera framing
  private panelOpen = true;
  private panelOffsetTarget = 1.45;
  private panelOffsetCurrent = 1.45;
  private camYTarget = 3.35;
  private camYCurrent = 3.35;
  private camZTarget = 10.6;
  private camZCurrent = 10.6;
  private lookYTarget = 2.75;
  private lookYCurrent = 2.75;
  private camShake = 0;

  // Loop
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private disposed = false;
  private paused = false;

  private particleGeos: THREE.BufferGeometry[] = [];
  private burstMatCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor(container: HTMLElement, callbacks: HoopSceneCallbacks, initialTheme: ThemeMode = 'light') {
    this.container = container;
    this.callbacks = callbacks;
    this.theme = initialTheme;

    this.scene = new THREE.Scene();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 70);
    // Framed gracefully for the taller Vista Aero hoop (HOOP_POS.y = 4.12)!
    this.camera.position.set(0, 3.35, 10.6);
    this.camera.lookAt(0, 2.75, -1.9);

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
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.setupLights();
    this.setupFloor();

    this.hoop = new Y2KBasketballHoop(initialTheme);
    this.scene.add(this.hoop.group);

    this.pool = new AeroPool(initialTheme);
    this.scene.add(this.pool.group);

    this.buildTrajectoryArc();
    this.particleGeos = [
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.TetrahedronGeometry(0.12, 0),
    ];

    this.applyTheme(initialTheme);

    this.bindEvents();
    this.updateCameraOffset();
    this.panelOffsetCurrent = this.panelOffsetTarget;
    this.camYCurrent = this.camYTarget;
    this.camZCurrent = this.camZTarget;
    this.lookYCurrent = this.lookYTarget;
    this.lastTime = performance.now();
    this.animate(this.lastTime);
  }

  private setupLights(): void {
    this.hemiLight = new THREE.HemisphereLight(0xd9f5ff, 0x0c4a66, 1.35);
    this.scene.add(this.hemiLight);

    const shadowRes = window.innerWidth < 900 ? 512 : 1024;
    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    this.keyLight.position.set(5, 11, 7.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 30;
    const d = 8.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.rimLeftLight = new THREE.DirectionalLight(0x5ae2f7, 0.95);
    this.rimLeftLight.position.set(-7.5, 5, -1.5);
    this.scene.add(this.rimLeftLight);

    this.rimRightLight = new THREE.DirectionalLight(0x3ce0cb, 0.82);
    this.rimRightLight.position.set(6.5, 4.5, 2.5);
    this.scene.add(this.rimRightLight);
  }

  private setupFloor(): void {
    // Invisible shadow-only catcher so objects float cleanly in pure empty space
    this.shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.12, color: 0x05283d });
    this.shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), this.shadowFloorMat);
    this.shadowFloor.rotation.x = -Math.PI / 2;
    this.shadowFloor.receiveShadow = true;
    this.scene.add(this.shadowFloor);
  }

  public setTheme(theme: ThemeMode): void {
    if (this.theme === theme) return;
    this.applyTheme(theme);
  }

  private applyTheme(theme: ThemeMode): void {
    this.theme = theme;

    if (this.aeroEnvHandle) {
      this.aeroEnvHandle.dispose();
    }
    this.aeroEnvHandle = createAeroEnvTexture(this.renderer, theme);
    this.scene.environment = this.aeroEnvHandle.envMap;
    this.scene.background = this.aeroEnvHandle.bgTexture;

    this.hoop.setTheme(theme);
    this.pool.setTheme(theme);

    if (theme === 'light') {
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0xb4d6e3);
      this.hemiLight.intensity = 1.48;
      this.keyLight.color.setHex(0xffffff);
      this.keyLight.intensity = 1.38;
      this.rimLeftLight.color.setHex(0x88dced);
      this.rimRightLight.color.setHex(0x76e0d6);
      this.shadowFloorMat.opacity = 0.12;
      this.renderer.toneMappingExposure = 1.04;
    } else if (theme === 'sunset') {
      this.hemiLight.color.setHex(0xffe6d0);
      this.hemiLight.groundColor.setHex(0xa8647d);
      this.hemiLight.intensity = 1.38;
      this.keyLight.color.setHex(0xfff4e6);
      this.keyLight.intensity = 1.42;
      this.rimLeftLight.color.setHex(0xffb596);
      this.rimRightLight.color.setHex(0xe890b8);
      this.shadowFloorMat.opacity = 0.14;
      this.renderer.toneMappingExposure = 1.06;
    } else if (theme === 'forest') {
      this.hemiLight.color.setHex(0xf2fbf5);
      this.hemiLight.groundColor.setHex(0x6ea384);
      this.hemiLight.intensity = 1.44;
      this.keyLight.color.setHex(0xfafff5);
      this.keyLight.intensity = 1.36;
      this.rimLeftLight.color.setHex(0x7be0b0);
      this.rimRightLight.color.setHex(0x68c4a0);
      this.shadowFloorMat.opacity = 0.13;
      this.renderer.toneMappingExposure = 1.05;
    } else {
      this.hemiLight.color.setHex(0x2a78b5);
      this.hemiLight.groundColor.setHex(0x04182c);
      this.hemiLight.intensity = 0.98;
      this.keyLight.color.setHex(0xd6f0ff);
      this.keyLight.intensity = 1.34;
      this.rimLeftLight.color.setHex(0x34b8f0);
      this.rimRightLight.color.setHex(0x26d4be);
      this.shadowFloorMat.opacity = 0.16;
      this.renderer.toneMappingExposure = 1.14;
    }

    this.updateArcTheme(theme);
  }

  private updateArcTheme(theme: ThemeMode): void {
    const count = this.arcDots.length;
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1);
      const coreMat = this.arcDots[i].material as THREE.MeshBasicMaterial;
      const outMat = this.arcOutlines[i].material as THREE.MeshBasicMaterial;
      if (theme === 'light' || theme === 'forest') {
        coreMat.color.setHSL(0.05 - t * 0.08, 1.0, 0.5);
        coreMat.opacity = 1.0 - t * 0.15;
        outMat.color.setHex(theme === 'forest' ? 0x0b2e1e : 0x06192b);
        outMat.opacity = 0.94 - t * 0.2;
      } else if (theme === 'sunset') {
        coreMat.color.setHSL(0.12 - t * 0.04, 1.0, 0.56);
        coreMat.opacity = 1.0 - t * 0.12;
        outMat.color.setHex(0x3a1126);
        outMat.opacity = 0.94 - t * 0.2;
      } else {
        coreMat.color.setHSL(0.13 - t * 0.08, 1.0, 0.56);
        coreMat.opacity = 1.0 - t * 0.1;
        outMat.color.setHex(0xffffff);
        outMat.opacity = 0.9 - t * 0.22;
      }
    }
    if (this.arcReticle && this.arcReticleOutline) {
      const rMat = this.arcReticle.material as THREE.MeshBasicMaterial;
      const roMat = this.arcReticleOutline.material as THREE.MeshBasicMaterial;
      if (theme === 'light') {
        rMat.color.setHex(0xff3d00);
        roMat.color.setHex(0x06192b);
      } else if (theme === 'forest') {
        rMat.color.setHex(0xff4d1a);
        roMat.color.setHex(0x0b2e1e);
      } else if (theme === 'sunset') {
        rMat.color.setHex(0xffe066);
        roMat.color.setHex(0x3a1126);
      } else {
        rMat.color.setHex(0xffe135);
        roMat.color.setHex(0xffffff);
      }
    }
  }

  private clampLaunchVelocity(vel: THREE.Vector3): THREE.Vector3 {
    const maxSpeed = 17.5;
    const lenSq = vel.lengthSq();
    if (lenSq > maxSpeed * maxSpeed) {
      vel.multiplyScalar(maxSpeed / Math.sqrt(lenSq));
    }
    vel.x = THREE.MathUtils.clamp(vel.x, -7.5, 7.5);
    vel.y = THREE.MathUtils.clamp(vel.y, 4.5, 16.5);
    vel.z = THREE.MathUtils.clamp(vel.z, -12.0, -1.8);
    return vel;
  }

  private buildTrajectoryArc(): void {
    // Sleek compact dual-layer trajectory dots (high contrast, never bulky!)
    const dotGeo = new THREE.SphereGeometry(0.048, 12, 10);
    const outGeo = new THREE.SphereGeometry(0.068, 12, 10);

    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xff4800,
        transparent: true,
        opacity: 0.98 - t * 0.18,
        depthWrite: false,
      });
      const outMat = new THREE.MeshBasicMaterial({
        color: 0x06192b,
        transparent: true,
        opacity: 0.9 - t * 0.2,
        side: THREE.BackSide,
        depthWrite: false,
      });

      const dot = new THREE.Mesh(dotGeo, coreMat);
      const outline = new THREE.Mesh(outGeo, outMat);
      const scale = 0.96 - t * 0.34;
      dot.scale.setScalar(scale);
      outline.scale.setScalar(scale);
      dot.renderOrder = 26;
      outline.renderOrder = 25;

      this.arcDots.push(dot);
      this.arcOutlines.push(outline);
      this.arcGroup.add(outline, dot);
    }

    // Compact target reticle ring at the end of the preview trajectory
    this.arcReticle = new THREE.Mesh(
      new THREE.TorusGeometry(0.145, 0.021, 10, 24),
      new THREE.MeshBasicMaterial({ color: 0xff3d00, transparent: true, opacity: 0.95, depthWrite: false })
    );
    this.arcReticleOutline = new THREE.Mesh(
      new THREE.TorusGeometry(0.145, 0.036, 10, 24),
      new THREE.MeshBasicMaterial({ color: 0x06192b, transparent: true, opacity: 0.85, side: THREE.BackSide, depthWrite: false })
    );
    this.arcReticle.renderOrder = 26;
    this.arcReticleOutline.renderOrder = 25;
    this.arcGroup.add(this.arcReticleOutline, this.arcReticle);

    this.arcGroup.visible = false;
    this.scene.add(this.arcGroup);
  }

  private updateCameraOffset(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    const isMobile = w < 900;

    if (isMobile) {
      this.panelOffsetTarget = 0;
      const portraitFactor = Math.max(0, 1.0 - aspect);
      if (this.panelOpen) {
        // Elevated angle frames backboard, full mini pool, and dock jellies cleanly between top bar and 43dvh bottom sheet
        this.camZTarget = 18.6 + portraitFactor * 4.6;
        this.camYTarget = 5.65;
        this.lookYTarget = -0.15 - portraitFactor * 0.75;
      } else {
        // Full-court mobile view: fit backboard, pool + dock jellies nicely inside portrait width
        this.camZTarget = 13.0 + portraitFactor * 4.8;
        this.camYTarget = 4.35 + portraitFactor * 0.3;
        this.lookYTarget = 2.45;
      }
    } else {
      const compactDesktop = w < 1160;
      this.panelOffsetTarget = this.panelOpen ? (compactDesktop ? 1.4 : 1.55) : 0;
      this.camZTarget = this.panelOpen ? (compactDesktop ? 13.0 : 12.2) : 11.4;
      this.camYTarget = 3.6;
      this.lookYTarget = 2.45;
    }
  }

  public setPanelOpen(open: boolean): void {
    this.panelOpen = open;
    this.updateCameraOffset();
  }

  public setSelectedTaskId(taskId: string | null): void {
    this.selectedTaskId = taskId;
  }

  private layoutDockJellies(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const isNarrow = w / Math.max(1, h) < 0.78;
    const isCompact = w < 1160;
    const docked = this.jellies.filter((p) => p.state === 'dock');
    const total = docked.length;
    docked.forEach((p, idx) => {
      const t = total === 1 ? 0 : (idx / (total - 1)) * 2 - 1;
      const maxSpread = isNarrow ? 1.8 : isCompact ? 2.45 : 2.85;
      const step = isNarrow ? 0.64 : isCompact ? 0.74 : 0.84;
      const spreadX = Math.min(maxSpread, step * Math.max(1, total - 1) * 0.62);
      const row = (isNarrow ? total > 4 : total > 5) && idx % 2 === 1 ? 1 : 0;
      const x = t * spreadX;
      const z = (isNarrow ? 2.5 : 2.65) + row * (isNarrow ? 0.56 : 0.72) + Math.abs(t) * 0.16;
      const y = (isNarrow ? 0.62 : 0.78) + (row === 0 ? 0.12 : 0.02);
      p.dockPos.set(x, y, z);
    });
  }

  public syncDockPlushies(items: LaunchableJelly[]): void {
    this.lastDockItems = items;
    const limited = items.slice(0, MAX_VISIBLE_DOCK);
    const keepIds = new Set(limited.map((i) => i.id));
    const itemMap = new Map(limited.map((i) => [i.id, i]));

    for (let i = this.jellies.length - 1; i >= 0; i--) {
      const p = this.jellies[i];
      if (p.state === 'dock') {
        const nextItem = itemMap.get(p.id);
        const visualChanged =
          nextItem &&
          (nextItem.shape !== p.shape ||
            nextItem.color !== p.color ||
            normalizeMaterialId(nextItem.material) !== normalizeMaterialId(p.material));
        if (!keepIds.has(p.id) || visualChanged) {
          this.removeJellyAt(i);
        }
      }
    }

    const existingIds = new Set(this.jellies.map((p) => p.id));
    limited.forEach((item) => {
      if (!existingIds.has(item.id)) {
        this.createDockJelly(item);
      }
    });

    this.layoutDockJellies();
  }

  private createDockJelly(item: LaunchableJelly): ActiveJelly {
    const visual = createJellyObject(item.shape, item.color, item.material, item.isReward);
    const startPos = new THREE.Vector3((Math.random() - 0.5) * 1.4, -0.5, 3.8);
    visual.root.position.copy(startPos);
    visual.shadowMesh.position.set(startPos.x, 0.012, startPos.z);

    this.scene.add(visual.root);
    this.scene.add(visual.shadowMesh);

    const active: ActiveJelly = {
      id: item.id,
      shape: item.shape,
      color: item.color,
      material: normalizeMaterialId(item.material),
      isReward: item.isReward,
      taskId: item.taskId,
      visual,
      state: 'dock',
      pos: startPos,
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      dockPos: startPos.clone().setY(0.8),
      bobSeed: Math.random() * Math.PI * 2,
      squash: 0,
      squashVel: 0,
      wobbleBoost: 0.4,
      rimHit: false,
      backboardHit: false,
      poleHitCooldown: 0,
      scored: false,
      groundBounced: false,
      groundTime: 0,
      poolTime: 0,
      poolSeed: Math.random() * Math.PI * 2,
      poolScale: 1,
      poolRetiring: false,
      windTime: 0,
      windSpeed: 0,
      windDir: new THREE.Vector3(-1, 0.24, -0.22).normalize(),
      windSeed: Math.random() * Math.PI * 2,
      prevY: startPos.y,
      lifeAfterSettle: 0,
      hoverScale: 1,
    };
    this.jellies.push(active);
    return active;
  }

  private removeJellyAt(index: number): void {
    const p = this.jellies[index];
    this.scene.remove(p.visual.root);
    this.scene.remove(p.visual.shadowMesh);
    p.visual.dispose();
    this.jellies.splice(index, 1);
  }

  private computeBallisticVelocity(
    from: THREE.Vector3,
    target: THREE.Vector3,
    flightTime: number
  ): THREE.Vector3 {
    // Compensate horizontally for airDrag = Math.pow(0.94, h) over flightTime
    const k = Math.log(0.94);
    const dragFactor = (1 - Math.exp(k * flightTime)) / (-k * flightTime);
    const vx = (target.x - from.x) / (flightTime * dragFactor);
    const vz = (target.z - from.z) / (flightTime * dragFactor);
    const vy = (target.y - from.y - 0.5 * GRAVITY * flightTime * flightTime) / flightTime;
    return new THREE.Vector3(vx, vy, vz);
  }

  public launchTaskPlushie(
    taskId: string,
    shape: ShapeKind,
    color: JellyColorId,
    material?: JellyMaterialId
  ): void {
    let target = this.jellies.find((p) => p.taskId === taskId && p.state === 'dock');
    if (!target) {
      target = this.createDockJelly({
        id: `quick_${taskId}_${Date.now()}`,
        shape,
        color,
        material,
        taskId,
      });
      target.pos.set((Math.random() - 0.5) * 1.4, 0.9, 3.45);
    }
    this.fireJellyAuto(target);
  }

  public spawnAndLaunchBonus(
    shape: ShapeKind,
    color: JellyColorId,
    material?: JellyMaterialId
  ): void {
    const p = this.createDockJelly({
      id: `bonus_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      shape,
      color,
      material,
      isBonus: true,
    });
    p.pos.set((Math.random() - 0.5) * 2.2, 0.95, 3.5);
    this.fireJellyAuto(p);
  }

  public launchRewardJelly(): void {
    let target = this.jellies.find((p) => p.isReward && p.state === 'dock');
    if (!target) {
      target = this.createDockJelly({
        id: `reward_${Date.now()}`,
        shape: 'circle',
        color: 'lemon',
        material: 'metallic',
        isReward: true,
      });
      target.pos.set(0, 1.0, 3.5);
    }
    this.fireJellyAuto(target);
  }

  private fireJellyAuto(p: ActiveJelly): void {
    const bankFlavor = Math.random() < 0.22;
    const aimTarget = HOOP_POS.clone();

    if (bankFlavor) {
      // Bank gently onto the shooter's square high enough to clear the rim & bracket from any dock angle
      const bankSpot = new THREE.Vector3(
        HOOP_POS.x + (Math.random() - 0.5) * 0.08,
        HOOP_POS.y + 0.8 + Math.random() * 0.06,
        BACKBOARD_Z + JELLY_RADIUS * 0.96
      );
      const bankTime = 1.02;
      const bankVel = this.computeBallisticVelocity(p.pos, bankSpot, bankTime);
      bankVel.z = Math.max(bankVel.z, -8.5);
      p.vel.copy(this.clampLaunchVelocity(bankVel));
    } else {
      aimTarget.x += (Math.random() - 0.5) * 0.12;
      aimTarget.z += (Math.random() - 0.5) * 0.08;
      aimTarget.y += 0.06;
      // Lofty graceful arc so the jelly drops steeply into the hoop without clipping the back rim
      const flightTime = 1.08 + Math.random() * 0.08;
      p.vel.copy(this.clampLaunchVelocity(this.computeBallisticVelocity(p.pos, aimTarget, flightTime)));
    }

    p.angVel.set(-4.8 + Math.random() * -1.8, (Math.random() - 0.5) * 2.8, (Math.random() - 0.5) * 2.8);
    p.state = 'flying';
    p.prevY = p.pos.y;
    p.squash = -0.28;
    p.wobbleBoost = 0.85;
    p.rimHit = false;
    p.backboardHit = false;
    p.poleHitCooldown = 0;
    p.scored = false;
    p.groundBounced = false;
    p.groundTime = 0;
    p.windTime = 0;
    p.windSpeed = 0;
    sound.playThrow(0.85);
  }

  public launchNextAvailable(): boolean {
    const next = this.jellies.find((p) => p.state === 'dock');
    if (!next) return false;
    this.fireJellyAuto(next);
    return true;
  }

  private getBurstMaterial(hex: string): THREE.MeshStandardMaterial {
    let mat = this.burstMatCache.get(hex);
    if (!mat) {
      const col = new THREE.Color(hex);
      mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.45,
        roughness: 0.14,
        metalness: 0.2,
      });
      this.burstMatCache.set(hex, mat);
    }
    return mat;
  }

  private spawnScoreBurst(origin: THREE.Vector3, colorId: JellyColorId): void {
    const pal = JELLY_PALETTE[normalizeColorId(colorId)];
    const hexes = [pal.baseHex, pal.shiftHex, pal.tipHex, '#00d9ff', '#24e0cc', '#ffffff'];
    const count = window.innerWidth < 900 ? 18 : 24;

    for (let i = 0; i < count; i++) {
      const geo = this.particleGeos[i % this.particleGeos.length];
      const mat = this.getBurstMaterial(hexes[i % hexes.length]);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);
      mesh.scale.setScalar(0.65 + Math.random() * 0.85);
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = 2.2 + Math.random() * 4.6;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * speed, 2.8 + Math.random() * 4.8, Math.sin(angle) * speed),
        angVel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14
        ),
        life: 0,
        maxLife: 0.88 + Math.random() * 0.55,
      });
    }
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
    this.cancelActiveDrag();
  };

  private cancelActiveDrag(): void {
    if (!this.draggingJelly) return;
    const p = this.draggingJelly;
    p.state = 'dock';
    this.draggingJelly = null;
    this.activePointerId = null;
    this.arcGroup.visible = false;
    this.renderer.domElement.style.cursor = 'default';
  }

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.mouseParallax.set(this.pointerNdc.x, this.pointerNdc.y);
  }

  private pickDockJelly(): ActiveJelly | null {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const docked = this.jellies.filter((p) => p.state === 'dock');
    const ray = this.raycaster.ray;

    let best: ActiveJelly | null = null;
    let bestDist = Infinity;

    for (const p of docked) {
      const hitDist = ray.distanceToPoint(p.pos);
      if (hitDist < JELLY_RADIUS * 1.48) {
        const camDist = p.pos.distanceTo(this.camera.position);
        if (camDist < bestDist) {
          bestDist = camDist;
          best = p;
        }
      }
    }
    return best;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.draggingJelly) return;
    sound.unlock();
    this.updatePointerNdc(e);
    const hit = this.pickDockJelly();
    if (!hit) return;

    this.activePointerId = e.pointerId;
    this.draggingJelly = hit;
    hit.state = 'dragging';
    hit.squash = 0.28;
    hit.wobbleBoost = 0.9;
    this.dragStartScreen.set(e.clientX, e.clientY);
    this.dragStartPos.copy(hit.pos);
    this.launchVelocity.copy(this.computeBallisticVelocity(hit.pos, HOOP_POS, 1.05));
    this.updateArcPreview(hit.pos, this.launchVelocity);
    this.arcGroup.visible = true;
    this.renderer.domElement.style.cursor = 'grabbing';
    sound.playGrab();

    if (this.callbacks.onSelectPlushie) {
      this.callbacks.onSelectPlushie(hit.taskId);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.draggingJelly && this.activePointerId !== null && e.pointerId !== this.activePointerId) {
      return;
    }
    this.updatePointerNdc(e);

    if (this.draggingJelly) {
      const dx = e.clientX - this.dragStartScreen.x;
      const dy = e.clientY - this.dragStartScreen.y;
      const isTouch = e.pointerType === 'touch';

      // Support BOTH classic slingshot (pull down) AND intuitive forward flick (swipe up)!
      const isSwipeUp = dy < -14;
      const powerScale = isTouch ? 125 : 150;
      const rawPull = isSwipeUp ? -dy / powerScale : dy / powerScale;
      const pullPower = THREE.MathUtils.clamp(rawPull, 0, 1.0);
      const aimXScale = isTouch ? 88 : 105;
      // Mirror horizontally only when pulling back like a slingshot
      const aimX = THREE.MathUtils.clamp((isSwipeUp ? dx : -dx) / aimXScale, -2.05, 2.05);

      const p = this.draggingJelly;
      const pullVisual = isSwipeUp ? 0 : pullPower;
      p.pos.set(
        THREE.MathUtils.clamp(this.dragStartPos.x - aimX * 0.14, -2.6, 2.6),
        THREE.MathUtils.clamp(this.dragStartPos.y - pullVisual * 0.28 + (isSwipeUp ? pullPower * 0.18 : 0), 0.55, 1.45),
        THREE.MathUtils.clamp(this.dragStartPos.z + pullVisual * 0.52 - (isSwipeUp ? pullPower * 0.22 : 0), 2.55, 4.4)
      );

      // Keep target strictly in front of the backboard so shots never fly through/behind it!
      const minTargetZ = BACKBOARD_Z + JELLY_RADIUS * 1.15;
      const maxTargetZ = HOOP_POS.z + 1.05;
      const targetZ = THREE.MathUtils.clamp(
        HOOP_POS.z + (0.42 - pullPower * 0.52),
        minTargetZ,
        maxTargetZ
      );
      const targetY = THREE.MathUtils.clamp(
        HOOP_POS.y + (pullPower - 0.35) * 0.65,
        HOOP_POS.y - 0.45,
        HOOP_POS.y + 0.55
      );
      this.tempVec.set(HOOP_POS.x + aimX * 0.92, targetY, targetZ);

      // Gentle sweet-spot aim assist when aiming close to the hoop center
      if (Math.abs(aimX) < 0.52 && pullPower >= 0.18 && pullPower <= 0.88) {
        this.tempVec.lerp(HOOP_POS, 0.46);
      }

      const flightTime = THREE.MathUtils.clamp(1.04 + pullPower * 0.14, 1.02, 1.22);
      this.launchVelocity.copy(
        this.clampLaunchVelocity(this.computeBallisticVelocity(p.pos, this.tempVec, flightTime))
      );
      this.updateArcPreview(p.pos, this.launchVelocity);
      return;
    }

    if (e.pointerType === 'mouse') {
      const hovered = this.pickDockJelly();
      this.hoveredJellyId = hovered ? hovered.id : null;
      this.renderer.domElement.style.cursor = hovered ? 'grab' : 'default';
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.cancelActiveDrag();
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.draggingJelly) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    const p = this.draggingJelly;
    this.draggingJelly = null;
    this.activePointerId = null;
    this.arcGroup.visible = false;
    this.renderer.domElement.style.cursor = 'default';

    p.vel.copy(this.clampLaunchVelocity(this.launchVelocity));
    p.angVel.set(-5.2, (Math.random() - 0.5) * 3.0, (Math.random() - 0.5) * 3.0);
    p.state = 'flying';
    p.prevY = p.pos.y;
    p.squash = -0.3;
    p.wobbleBoost = 0.95;
    p.rimHit = false;
    p.backboardHit = false;
    p.poleHitCooldown = 0;
    p.scored = false;
    p.groundBounced = false;
    p.groundTime = 0;
    p.windTime = 0;
    p.windSpeed = 0;

    const power = THREE.MathUtils.clamp(p.vel.length() / 13, 0.4, 1.0);
    sound.playThrow(power);
  };

  private updateArcPreview(origin: THREE.Vector3, vel: THREE.Vector3): void {
    const dtStep = 0.072;
    const bbHalfW = BACKBOARD_WIDTH / 2 + 0.1;
    const bbHalfH = BACKBOARD_HEIGHT / 2 + 0.1;
    const bbFrontZ = BACKBOARD_Z + 0.055 + JELLY_RADIUS * 0.88;

    let hitStopIdx = -1;
    let lastVisibleIdx = 0;
    const kDrag = Math.log(0.94);
    for (let i = 0; i < this.arcDots.length; i++) {
      const t = (i + 1) * dtStep;
      const dragTravel = (1 - Math.exp(kDrag * t)) / -kDrag;
      const x = origin.x + vel.x * dragTravel;
      const y = origin.y + vel.y * t + 0.5 * GRAVITY * t * t;
      const z = origin.z + vel.z * dragTravel;

      const hitFloor = y <= JELLY_RADIUS * 0.7;
      const hitBoard =
        z <= bbFrontZ &&
        Math.abs(x - HOOP_POS.x) <= bbHalfW &&
        Math.abs(y - BACKBOARD_CENTER_Y) <= bbHalfH;

      if (hitStopIdx >= 0) {
        this.arcDots[i].visible = false;
        this.arcOutlines[i].visible = false;
        continue;
      }

      const clampedY = Math.max(JELLY_RADIUS * 0.7, y);
      const clampedZ = hitBoard ? bbFrontZ : z;
      this.arcDots[i].visible = true;
      this.arcOutlines[i].visible = true;
      this.arcDots[i].position.set(x, clampedY, clampedZ);
      this.arcOutlines[i].position.set(x, clampedY, clampedZ);
      lastVisibleIdx = i;

      if (hitFloor || hitBoard) {
        hitStopIdx = i;
      }
    }

    const last = this.arcDots[lastVisibleIdx];
    if (last && this.arcReticle && this.arcReticleOutline) {
      this.arcReticle.visible = true;
      this.arcReticleOutline.visible = true;
      this.arcReticle.position.copy(last.position);
      this.arcReticleOutline.position.copy(last.position);
      this.arcReticle.lookAt(this.camera.position);
      this.arcReticleOutline.lookAt(this.camera.position);
    }
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 900 ? 1.5 : 2));
    this.renderer.setSize(w, h);
    this.updateCameraOffset();
    if (this.lastDockItems.length > 0) {
      this.layoutDockJellies();
    }
  };

  private resolveBoxCollision(
    p: ActiveJelly,
    radius: number,
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    restitution: number,
    onHit?: (impactSpeed: number, normalZ: number) => void
  ): boolean {
    const closestX = THREE.MathUtils.clamp(p.pos.x, cx - hx, cx + hx);
    const closestY = THREE.MathUtils.clamp(p.pos.y, cy - hy, cy + hy);
    const closestZ = THREE.MathUtils.clamp(p.pos.z, cz - hz, cz + hz);

    let dx = p.pos.x - closestX;
    let dy = p.pos.y - closestY;
    let dz = p.pos.z - closestZ;
    const dSq = dx * dx + dy * dy + dz * dz;

    if (dSq >= radius * radius) return false;

    let nx = 0;
    let ny = 0;
    let nz = 1;
    let pen = 0;

    if (dSq > 0.000001) {
      const dist = Math.sqrt(dSq);
      nx = dx / dist;
      ny = dy / dist;
      nz = dz / dist;
      pen = radius - dist;
    } else {
      // Sphere center is deep inside box — push out along shallowest axis
      const px = hx - Math.abs(p.pos.x - cx);
      const py = hy - Math.abs(p.pos.y - cy);
      const pz = hz - Math.abs(p.pos.z - cz);
      if (pz <= px && pz <= py) {
        nx = 0;
        ny = 0;
        nz = p.pos.z >= cz ? 1 : -1;
        pen = pz + radius;
      } else if (py <= px) {
        nx = 0;
        ny = p.pos.y >= cy ? 1 : -1;
        nz = 0;
        pen = py + radius;
      } else {
        nx = p.pos.x >= cx ? 1 : -1;
        ny = 0;
        nz = 0;
        pen = px + radius;
      }
    }

    p.pos.x += nx * pen;
    p.pos.y += ny * pen;
    p.pos.z += nz * pen;

    const vn = p.vel.x * nx + p.vel.y * ny + p.vel.z * nz;
    if (vn < 0) {
      const speed = Math.abs(vn);
      p.vel.x -= (1 + restitution) * vn * nx;
      p.vel.y -= (1 + restitution) * vn * ny;
      p.vel.z -= (1 + restitution) * vn * nz;
      // Gentle tangential friction so rebounds stay calm & controllable
      const tx = p.vel.x - (p.vel.x * nx + p.vel.y * ny + p.vel.z * nz) * nx;
      const ty = p.vel.y - (p.vel.x * nx + p.vel.y * ny + p.vel.z * nz) * ny;
      const tz = p.vel.z - (p.vel.x * nx + p.vel.y * ny + p.vel.z * nz) * nz;
      p.vel.x -= tx * 0.14;
      p.vel.y -= ty * 0.1;
      p.vel.z -= tz * 0.14;
      if (onHit) onHit(speed, nz);
    }
    return true;
  }

  private resolveBackboardAndPoleCollisions(p: ActiveJelly, radius: number): void {
    // 1) Exact 3D AABB-vs-Sphere collision for backboard (front, back, top, bottom, sides & corners!)
    this.resolveBoxCollision(
      p,
      radius,
      HOOP_POS.x,
      BACKBOARD_CENTER_Y,
      BACKBOARD_Z,
      BACKBOARD_WIDTH / 2 + 0.04,
      BACKBOARD_HEIGHT / 2 + 0.04,
      0.056,
      0.52,
      (speed, nz) => {
        p.squash = -Math.min(0.32, speed * 0.036);
        p.wobbleBoost = 0.95;
        if (nz > 0.5) {
          p.backboardHit = true;
          // Guide gentle front-face bank shots slightly toward hoop center X for satisfying play!
          p.vel.x += (HOOP_POS.x - p.pos.x) * 0.12;
          p.vel.z = Math.min(p.vel.z, 3.6);
        }
        sound.playBackboardHit(speed / 9);
      }
    );

    // 1b) Rim mounting bracket / neck arm behind the rim
    const armLen = HOOP_POS.z - RIM_RADIUS - BACKBOARD_Z;
    this.resolveBoxCollision(
      p,
      radius * 0.95,
      HOOP_POS.x,
      HOOP_POS.y - 0.04,
      BACKBOARD_Z + armLen * 0.5 + 0.04,
      0.26,
      0.14,
      armLen * 0.5 + 0.05,
      0.48,
      (speed) => {
        p.squash = -Math.min(0.28, speed * 0.035);
        p.wobbleBoost = 0.85;
        if (p.poleHitCooldown <= 0) {
          p.poleHitCooldown = 0.14;
          sound.playRimHit(Math.min(0.9, speed / 9));
        }
      }
    );

    // 2) Curved mast pole + support brace capsule-segment collisions
    for (let k = 0; k < this.hoop.poleSegments.length; k++) {
      const seg = this.hoop.poleSegments[k];
      this.segAB.subVectors(seg.b, seg.a);
      this.segAP.subVectors(p.pos, seg.a);
      const abLenSq = this.segAB.lengthSq();
      const t = abLenSq > 0.00001 ? THREE.MathUtils.clamp(this.segAP.dot(this.segAB) / abLenSq, 0, 1) : 0;
      this.segClosest.copy(seg.a).addScaledVector(this.segAB, t);

      const dx = p.pos.x - this.segClosest.x;
      const dy = p.pos.y - this.segClosest.y;
      const dz = p.pos.z - this.segClosest.z;
      const minDist = radius + seg.radius;
      const dSq = dx * dx + dy * dy + dz * dz;

      if (dSq < minDist * minDist && dSq > 0.000001) {
        const dist = Math.sqrt(dSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        const push = minDist - dist;
        p.pos.x += nx * push;
        p.pos.y += ny * push;
        p.pos.z += nz * push;

        const vn = p.vel.x * nx + p.vel.y * ny + p.vel.z * nz;
        if (vn < 0) {
          const restitution = 0.48;
          p.vel.x -= (1 + restitution) * vn * nx;
          p.vel.y -= (1 + restitution) * vn * ny;
          p.vel.z -= (1 + restitution) * vn * nz;
          p.angVel.x += (Math.random() - 0.5) * 3.5;
          p.angVel.y += (Math.random() - 0.5) * 3.5;
          p.squash = -Math.min(0.32, Math.abs(vn) * 0.045);
          p.wobbleBoost = 0.9;
          if (p.poleHitCooldown <= 0) {
            p.poleHitCooldown = 0.14;
            sound.playRimHit(Math.min(1, Math.abs(vn) / 8));
          }
        }
      }
    }

    // 3) Circular metallic base flange cylinder collision
    const base = this.hoop.baseCollider;
    const bdx = p.pos.x - base.x;
    const bdz = p.pos.z - base.z;
    const bDistSq = bdx * bdx + bdz * bdz;
    const maxR = base.radius + radius * 0.85;
    if (bDistSq < maxR * maxR && p.pos.y - radius < base.topY) {
      if (p.pos.y >= base.topY + radius * 0.15) {
        p.pos.y = base.topY + radius;
        if (p.vel.y < 0) {
          if (Math.abs(p.vel.y) > 0.9) {
            sound.playRimHit(Math.min(0.85, Math.abs(p.vel.y) / 10));
            p.squash = -Math.min(0.3, Math.abs(p.vel.y) * 0.038);
            p.wobbleBoost = 0.8;
          }
          p.vel.y = Math.abs(p.vel.y) * 0.46;
          p.vel.x *= 0.82;
          p.vel.z *= 0.82;
        }
      } else if (bDistSq > 0.00001) {
        const bDist = Math.sqrt(bDistSq);
        const nx = bdx / bDist;
        const nz = bdz / bDist;
        p.pos.x = base.x + nx * maxR;
        p.pos.z = base.z + nz * maxR;
        const vn = p.vel.x * nx + p.vel.z * nz;
        if (vn < 0) {
          const restitution = 0.48;
          p.vel.x -= (1 + restitution) * vn * nx;
          p.vel.z -= (1 + restitution) * vn * nz;
          p.wobbleBoost = 0.7;
          if (p.poleHitCooldown <= 0) {
            p.poleHitCooldown = 0.14;
            sound.playRimHit(Math.min(0.85, Math.abs(vn) / 9));
          }
        }
      }
    }
  }

  private resolveRimTorusCollision(p: ActiveJelly, radius: number): void {
    const dx = p.pos.x - HOOP_POS.x;
    const dy = p.pos.y - HOOP_POS.y;
    const dz = p.pos.z - HOOP_POS.z;

    // Closest point on the horizontal rim circle of radius RIM_RADIUS
    const horizDist = Math.hypot(dx, dz);
    let ringX: number;
    let ringZ: number;
    if (horizDist > 0.0001) {
      ringX = (dx / horizDist) * RIM_RADIUS;
      ringZ = (dz / horizDist) * RIM_RADIUS;
    } else {
      ringX = RIM_RADIUS;
      ringZ = 0;
    }

    const rdx = dx - ringX;
    const rdy = dy;
    const rdz = dz - ringZ;
    const minDist = radius + RIM_TUBE;
    const dSq = rdx * rdx + rdy * rdy + rdz * rdz;

    if (dSq < minDist * minDist && dSq > 0.000001) {
      const dist = Math.sqrt(dSq);
      const nx = rdx / dist;
      const ny = rdy / dist;
      const nz = rdz / dist;
      const push = minDist - dist;
      p.pos.x += nx * push;
      p.pos.y += ny * push;
      p.pos.z += nz * push;

      const vn = p.vel.x * nx + p.vel.y * ny + p.vel.z * nz;
      if (vn < 0) {
        // Slightly damped rim restitution prevents wild catapult bounces while keeping soft juicy feel
        const restitution = 0.5;
        p.vel.x -= (1 + restitution) * vn * nx;
        p.vel.y -= (1 + restitution) * vn * ny;
        p.vel.z -= (1 + restitution) * vn * nz;
        p.vel.x *= 0.94;
        p.vel.z *= 0.94;
        p.angVel.x += (Math.random() - 0.5) * 3.0;
        p.angVel.z += (Math.random() - 0.5) * 3.0;
        p.squash = -Math.min(0.3, Math.abs(vn) * 0.038);
        p.wobbleBoost = 0.95;
        if (!p.rimHit) {
          p.rimHit = true;
          sound.playRimHit(Math.min(1, Math.abs(vn) / 8));
        }
      }
    }
  }

  private stepPhysics(dt: number): void {
    // Adaptive substeps prevent high-speed tunneling through the rim or backboard even on mobile frame drops
    const subSteps = Math.max(4, Math.min(8, Math.ceil(dt / 0.006)));
    const h = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      for (let i = 0; i < this.jellies.length; i++) {
        const p = this.jellies[i];
        if (p.poleHitCooldown > 0) p.poleHitCooldown = Math.max(0, p.poleHitCooldown - h);
        if (p.state !== 'flying' && p.state !== 'settling') continue;

        p.prevY = p.pos.y;
        p.vel.y += GRAVITY * h;
        // Subtle air drag keeps rebounds and misses grounded and believable
        const airDrag = Math.pow(0.94, h);
        p.vel.x *= airDrag;
        p.vel.z *= airDrag;
        p.pos.addScaledVector(p.vel, h);

        p.visual.bodyGroup.rotation.x += p.angVel.x * h;
        p.visual.bodyGroup.rotation.y += p.angVel.y * h;
        p.visual.bodyGroup.rotation.z += p.angVel.z * h;

        const bodyRadius = JELLY_RADIUS * 0.9;

        // Backboard (exact 3D AABB), mounting bracket, curved pole, support brace, and circular base
        this.resolveBackboardAndPoleCollisions(p, bodyRadius);

        // Exact continuous torus rim collision (zero gaps, zero crazy sideways deflections!)
        this.resolveRimTorusCollision(p, bodyRadius);

        // Net cord interaction
        if (
          p.pos.y < HOOP_POS.y + 0.35 &&
          p.pos.y > HOOP_POS.y - 1.6 &&
          Math.abs(p.pos.x - HOOP_POS.x) < RIM_RADIUS + 0.65 &&
          Math.abs(p.pos.z - HOOP_POS.z) < RIM_RADIUS + 0.65
        ) {
          this.hoop.interactWithBody(p.pos, p.vel, bodyRadius);
          p.vel.x *= 0.978;
          p.vel.z *= 0.978;
        }

        // Score detection (slightly generous radius so rim-grazers that drop in always count!)
        if (!p.scored && p.prevY >= HOOP_POS.y - 0.04 && p.pos.y < HOOP_POS.y - 0.04 && p.vel.y < 0) {
          const rx = p.pos.x - HOOP_POS.x;
          const rz = p.pos.z - HOOP_POS.z;
          const radialDist = Math.sqrt(rx * rx + rz * rz);
          if (radialDist < RIM_RADIUS * 0.9) {
            p.scored = true;
            // Net smoothly guides scored jellies downward with slight natural lateral carry
            p.vel.x *= 0.42;
            p.vel.z *= 0.36;
            p.vel.y = Math.min(p.vel.y, -2.5);
            const isSwish = !p.rimHit && !p.backboardHit;
            this.hoop.triggerRimPulse();
            this.camShake = isSwish ? 0.14 : 0.09;
            sound.playSwish(isSwish);
            this.spawnScoreBurst(
              new THREE.Vector3(HOOP_POS.x, HOOP_POS.y - 0.25, HOOP_POS.z),
              p.isReward ? 'lemon' : p.color
            );

            this.callbacks.onScore({
              shape: p.shape,
              color: p.color,
              material: p.material,
              taskId: p.taskId,
              isSwish,
              isBankShot: p.backboardHit,
              isReward: p.isReward,
              worldPosition: { x: p.pos.x, y: p.pos.y, z: p.pos.z },
            });
          }
        }

        // Smoothly pull scored jellies toward the pool drop zone & pre-scale radius while falling through the net
        if (p.scored) {
          const pdx = POOL_CENTER_X - p.pos.x;
          const pdz = POOL_CENTER_Z - p.pos.z;
          if (p.pos.y < HOOP_POS.y - 0.5 && p.pos.y > POOL_RIM_HEIGHT) {
            p.vel.x += pdx * 1.15 * h;
            p.vel.z += pdz * 0.72 * h;
            p.vel.x *= Math.pow(0.68, h);
            p.vel.z *= Math.pow(0.68, h);
            const tScale = THREE.MathUtils.clamp(
              (HOOP_POS.y - 0.5 - p.pos.y) / Math.max(0.5, HOOP_POS.y - 0.5 - POOL_RIM_HEIGHT - 0.12),
              0,
              1
            );
            p.poolScale = THREE.MathUtils.lerp(1.0, POOL_JELLY_SCALE, tScale);
          }
        }

        // Scored jelly enters the empty dry basin seamlessly (preserving real velocity & spin!)
        if (p.scored && p.pos.y <= POOL_RIM_HEIGHT + 0.18) {
          const pdx = p.pos.x - POOL_CENTER_X;
          const pdz = p.pos.z - POOL_CENTER_Z;
          const pDist = Math.hypot(pdx, pdz);
          const safeEntryR = POOL_INNER_RADIUS - 0.36;
          if (pDist > safeEntryR && pDist > 0.0001) {
            // Gently steer inward inside the lip rather than teleporting abruptly
            const nx = pdx / pDist;
            const nz = pdz / pDist;
            p.pos.x = POOL_CENTER_X + nx * safeEntryR;
            p.pos.z = POOL_CENTER_Z + nz * safeEntryR;
            const outward = p.vel.x * nx + p.vel.z * nz;
            if (outward > 0) {
              p.vel.x -= nx * outward * 1.1;
              p.vel.z -= nz * outward * 1.1;
            }
          }
          p.state = 'pool';
          p.poolTime = 0;
          p.poolScale = Math.min(p.poolScale, POOL_JELLY_SCALE + 0.04);
          p.poolRetiring = false;
          p.groundBounced = false;
          p.vel.y = Math.min(p.vel.y, -2.0);
          // Tiny organic air-tumble variation so repeated swishes spread organically across the basin
          p.vel.x += (Math.random() - 0.5) * 0.65;
          p.vel.z += (Math.random() - 0.5) * 0.65;

          // Cap collected jellies so the scene stays snappy even after many rounds
          const activePool = this.jellies.filter((j) => j.state === 'pool' && !j.poolRetiring);
          if (activePool.length > MAX_POOL_JELLIES) {
            activePool.sort((a, b) => b.poolTime - a.poolTime);
            const overflow = activePool.length - MAX_POOL_JELLIES;
            for (let k = 0; k < overflow; k++) {
              activePool[k].poolRetiring = true;
            }
          }
          continue;
        }

        // Missed jelly bounces off the rounded torus rim lip & outer wall so wind sweeps it away cleanly
        if (!p.scored) {
          const pdx = p.pos.x - POOL_CENTER_X;
          const pdz = p.pos.z - POOL_CENTER_Z;
          const pDist = Math.hypot(pdx, pdz);
          const rimCenterR = (POOL_OUTER_RADIUS + POOL_INNER_RADIUS) * 0.5;
          const rimTubeR = 0.11;
          const rimLipY = POOL_RIM_HEIGHT - 0.015;
          const poolBlockR = POOL_OUTER_RADIUS + bodyRadius * 0.72;

          if (pDist < poolBlockR + 0.12 && p.pos.y - bodyRadius < rimLipY + rimTubeR + 0.1) {
            const nxH = pDist > 0.0001 ? pdx / pDist : 1;
            const nzH = pDist > 0.0001 ? pdz / pDist : 0;

            // Check rounded top torus rim first for believable glancing bounces
            const dr = pDist - rimCenterR;
            const dy = p.pos.y - rimLipY;
            const torusDist = Math.hypot(dr, dy);
            const minTorus = bodyRadius + rimTubeR;

            if (pDist >= rimCenterR - 0.35 && torusDist < minTorus && torusDist > 0.0001) {
              const nr = dr / torusDist;
              const ny = dy / torusDist;
              // Always bias outward so missed shots never drop into the pool
              const outNr = Math.max(0.28, nr);
              const nLen = Math.hypot(outNr, ny) || 1;
              const fx = nxH * (outNr / nLen);
              const fy = ny / nLen;
              const fz = nzH * (outNr / nLen);
              const push = minTorus - torusDist;
              p.pos.x += fx * push;
              p.pos.y += fy * push;
              p.pos.z += fz * push;

              const vn = p.vel.x * fx + p.vel.y * fy + p.vel.z * fz;
              if (vn < 0) {
                p.vel.x -= 1.48 * vn * fx;
                p.vel.y -= 1.48 * vn * fy;
                p.vel.z -= 1.48 * vn * fz;
                p.vel.x += nxH * 0.9;
                p.vel.z += nzH * 0.7;
                p.angVel.z -= nxH * 2.4;
                p.angVel.x += nzH * 2.4;
                p.groundBounced = true;
                p.squash = -Math.min(0.3, Math.abs(vn) * 0.036);
                p.wobbleBoost = Math.max(p.wobbleBoost, 0.85);
                if (p.poleHitCooldown <= 0) {
                  p.poleHitCooldown = 0.12;
                  sound.playBounce(Math.min(0.75, Math.abs(vn) / 8));
                }
              }
            } else if (pDist < poolBlockR && p.pos.y - bodyRadius < rimLipY) {
              if (p.pos.y >= rimLipY && p.vel.y < 0) {
                p.pos.y = rimLipY + bodyRadius;
                p.vel.y = Math.abs(p.vel.y) * 0.44;
                p.vel.x += nxH * 2.2;
                p.vel.z += nzH * 1.6;
                p.groundBounced = true;
                p.squash = -Math.min(0.28, Math.abs(p.vel.y) * 0.038);
                p.wobbleBoost = 0.85;
                sound.playBounce(0.5);
              } else if (pDist > 0.0001) {
                p.pos.x = POOL_CENTER_X + nxH * poolBlockR;
                p.pos.z = POOL_CENTER_Z + nzH * poolBlockR;
                const vn = p.vel.x * nxH + p.vel.z * nzH;
                if (vn < 0) {
                  p.vel.x -= 1.48 * vn * nxH;
                  p.vel.z -= 1.48 * vn * nzH;
                  p.wobbleBoost = 0.7;
                  sound.playBounce(0.42);
                }
              }
            }
          }
        }

        // Soft invisible back/side court guard prevents objects from flying to strange far-off places
        if (p.pos.z < BACKBOARD_Z - 3.6 && p.vel.z < 0) {
          p.pos.z = BACKBOARD_Z - 3.6;
          p.vel.z = -p.vel.z * 0.25;
          p.vel.x *= 0.65;
        }
        if (Math.abs(p.pos.x) > 7.5) {
          p.pos.x = Math.sign(p.pos.x) * 7.5;
          p.vel.x = -p.vel.x * 0.3;
        }

        // Extra bouncy gelatin floor bounce!
        if (p.pos.y < JELLY_RADIUS) {
          p.pos.y = JELLY_RADIUS;
          if (Math.abs(p.vel.y) > 1.0) {
            sound.playBounce(Math.abs(p.vel.y) / 9);
            p.squash = -Math.min(0.36, Math.abs(p.vel.y) * 0.04);
            p.wobbleBoost = Math.min(1.0, Math.abs(p.vel.y) * 0.12);
          }
          p.groundBounced = true;
          p.vel.y = Math.abs(p.vel.y) * (p.scored ? 0.44 : 0.48);
          p.vel.x *= 0.78;
          p.vel.z *= 0.78;
          p.angVel.multiplyScalar(0.76);

          if (p.state === 'flying' && Math.abs(p.vel.y) < 1.35) {
            p.state = 'settling';
          }
        }
      }

      // Dry empty-pool physics: integrate collected jellies with curved cove, rolling torque, and 2-iter PBD stacking
      const poolBodies: ActiveJelly[] = [];
      for (let i = 0; i < this.jellies.length; i++) {
        const p = this.jellies[i];
        if (p.state !== 'pool' || p.poolRetiring) continue;
        poolBodies.push(p);

        const r = JELLY_RADIUS * p.poolScale * 0.9;
        const floorY = POOL_FLOOR_Y + r * 0.88;
        const onFloor = p.pos.y <= floorY + 0.03;

        // Calm sleep threshold kills micro-jitter on settled jellies inside the empty pile
        const speedSq = p.vel.lengthSq();
        if (onFloor && speedSq < 0.012) {
          p.vel.set(0, 0, 0);
          p.angVel.multiplyScalar(Math.pow(0.08, h));
        } else {
          p.vel.y += GRAVITY * h;
          const airDrag = Math.pow(0.84, h);
          p.vel.x *= airDrag;
          p.vel.z *= airDrag;
          // Gentle max speed clamp so stacked impacts never explode
          if (p.vel.lengthSq() > 144) {
            p.vel.multiplyScalar(12 / p.vel.length());
          }
          p.pos.addScaledVector(p.vel, h);
        }

        // Spin naturally while tumbling or rolling across the empty basin floor
        p.visual.bodyGroup.rotation.x += p.angVel.x * h;
        p.visual.bodyGroup.rotation.y += p.angVel.y * h;
        p.visual.bodyGroup.rotation.z += p.angVel.z * h;
      }

      // 2-iteration PBD solver: sphere-sphere separation first, THEN curved basin floor/cove/wall projection
      const poolCount = poolBodies.length;
      if (poolCount > 0) {
        const solverIters = 2;
        for (let iter = 0; iter < solverIters; iter++) {
          const isResponseIter = iter === 0;

          // 1) Resting-aware 3D sphere-sphere collisions so falling jellies pile cleanly onto resting ones
          for (let i = 0; i < poolCount; i++) {
            const a = poolBodies[i];
            const ra = JELLY_RADIUS * a.poolScale * 0.9;
            const aResting = a.pos.y <= POOL_FLOOR_Y + ra * 0.95 && a.vel.lengthSq() < 0.16;

            for (let j = i + 1; j < poolCount; j++) {
              const b = poolBodies[j];
              const rb = JELLY_RADIUS * b.poolScale * 0.9;
              const minDist = ra + rb;
              const dx = b.pos.x - a.pos.x;
              const dy = b.pos.y - a.pos.y;
              const dz = b.pos.z - a.pos.z;
              const dSq = dx * dx + dy * dy + dz * dz;
              if (dSq >= minDist * minDist || dSq < 0.000001) continue;

              const dist = Math.sqrt(dSq);
              const nx = dx / dist;
              const ny = dy / dist;
              const nz = dz / dist;
              const pen = minDist - dist;

              const bResting = b.pos.y <= POOL_FLOOR_Y + rb * 0.95 && b.vel.lengthSq() < 0.16;
              let wa = 0.5;
              let wb = 0.5;
              if (aResting && !bResting) {
                wa = 0.22;
                wb = 0.78;
              } else if (bResting && !aResting) {
                wa = 0.78;
                wb = 0.22;
              }

              a.pos.x -= nx * pen * wa;
              a.pos.y -= ny * pen * wa;
              a.pos.z -= nz * pen * wa;
              b.pos.x += nx * pen * wb;
              b.pos.y += ny * pen * wb;
              b.pos.z += nz * pen * wb;

              if (isResponseIter) {
                const rvx = b.vel.x - a.vel.x;
                const rvy = b.vel.y - a.vel.y;
                const rvz = b.vel.z - a.vel.z;
                const vn = rvx * nx + rvy * ny + rvz * nz;
                if (vn < 0) {
                  // Soft gelatin restitution fading to zero on tiny contact speeds for zero jitter
                  const e = Math.abs(vn) < 0.85 ? 0 : 0.36;
                  const jImp = -(1 + e) * vn / (wa + wb);
                  a.vel.x -= jImp * wa * nx;
                  a.vel.y -= jImp * wa * ny;
                  a.vel.z -= jImp * wa * nz;
                  b.vel.x += jImp * wb * nx;
                  b.vel.y += jImp * wb * ny;
                  b.vel.z += jImp * wb * nz;

                  // Subtle tangential friction between touching jellies keeps stacked layers steady
                  const tx = rvx - vn * nx;
                  const ty = rvy - vn * ny;
                  const tz = rvz - vn * nz;
                  const mu = 0.24;
                  a.vel.x += tx * wa * mu;
                  a.vel.y += ty * wa * mu * 0.4;
                  a.vel.z += tz * wa * mu;
                  b.vel.x -= tx * wb * mu;
                  b.vel.y -= ty * wb * mu * 0.4;
                  b.vel.z -= tz * wb * mu;

                  if (Math.abs(vn) > 1.25) {
                    const sq = Math.min(0.24, Math.abs(vn) * 0.028);
                    a.squash = -Math.max(-a.squash, sq);
                    b.squash = -Math.max(-b.squash, sq);
                    a.wobbleBoost = Math.max(a.wobbleBoost, Math.min(0.85, Math.abs(vn) * 0.14));
                    b.wobbleBoost = Math.max(b.wobbleBoost, Math.min(0.85, Math.abs(vn) * 0.14));
                    // Subtle spin transfer when a jelly glances off a neighbor
                    a.angVel.z -= nz * vn * 0.25;
                    b.angVel.z += nz * vn * 0.25;
                  }
                }
              }
            }
          }

          // 2) Curved empty basin floor + beveled cove fillet + slightly flared inner wall containment
          for (let i = 0; i < poolCount; i++) {
            const p = poolBodies[i];
            const r = JELLY_RADIUS * p.poolScale * 0.9;
            const floorY = POOL_FLOOR_Y + r * 0.88;
            const coveStartR = POOL_INNER_RADIUS - 0.36;
            const coveRadius = 0.22;

            // Flat & curved cove floor
            const dx = p.pos.x - POOL_CENTER_X;
            const dz = p.pos.z - POOL_CENTER_Z;
            const dist = Math.hypot(dx, dz);
            const nxH = dist > 0.0001 ? dx / dist : 1;
            const nzH = dist > 0.0001 ? dz / dist : 0;

            let hitFloor = false;
            if (dist <= coveStartR) {
              if (p.pos.y < floorY) {
                const impactVy = p.vel.y;
                p.pos.y = floorY;
                hitFloor = true;
                if (isResponseIter && impactVy < -0.5) {
                  this.onPoolFloorImpact(p, poolBodies, impactVy, r);
                } else if (p.vel.y < 0) {
                  p.vel.y = 0;
                }
              }
            } else {
              // Curved molded inner cove gently banks edge jellies back toward the floor interior
              const dr = Math.min(coveRadius, dist - coveStartR);
              const coveRise = coveRadius - Math.sqrt(Math.max(0, coveRadius * coveRadius - dr * dr));
              const localFloorY = floorY + coveRise * 0.72;
              if (p.pos.y < localFloorY) {
                const slope = dr / Math.max(0.04, Math.sqrt(Math.max(0.001, coveRadius * coveRadius - dr * dr)));
                const invLen = 1 / Math.hypot(slope * 0.72, 1);
                const fnx = -nxH * slope * 0.72 * invLen;
                const fny = invLen;
                const fnz = -nzH * slope * 0.72 * invLen;

                const impactVy = p.vel.y;
                p.pos.y = localFloorY;
                hitFloor = true;

                if (isResponseIter) {
                  const vn = p.vel.x * fnx + p.vel.y * fny + p.vel.z * fnz;
                  if (vn < 0) {
                    const e = Math.abs(vn) < 0.85 ? 0 : 0.34;
                    p.vel.x -= (1 + e) * vn * fnx;
                    p.vel.y -= (1 + e) * vn * fny;
                    p.vel.z -= (1 + e) * vn * fnz;
                    if (impactVy < -0.9) {
                      this.onPoolFloorImpact(p, poolBodies, impactVy, r, true);
                    }
                  }
                }
              }
            }

            // Realistic ground rolling friction & roll torque (circles roll happily, cubes/triangles settle calmly)
            if (hitFloor && isResponseIter) {
              const isRound = p.shape === 'circle';
              const dragRate = isRound ? 0.28 : 0.12;
              const dampFactor = Math.pow(dragRate, h);
              p.vel.x *= dampFactor;
              p.vel.z *= dampFactor;
              const targetRollX = p.vel.z / Math.max(0.1, r);
              const targetRollZ = -p.vel.x / Math.max(0.1, r);
              const rollBlend = Math.min(1, h * (isRound ? 12 : 7));
              p.angVel.x += (targetRollX - p.angVel.x) * rollBlend;
              p.angVel.z += (targetRollZ - p.angVel.z) * rollBlend;
              p.angVel.y *= Math.pow(0.25, h);
            }

            // Slightly flared inner basin wall matching the visual Lathe profile
            const tWall = THREE.MathUtils.clamp(
              (p.pos.y - POOL_FLOOR_Y) / Math.max(0.01, POOL_RIM_HEIGHT - POOL_FLOOR_Y),
              0,
              1
            );
            const innerWallR = POOL_INNER_RADIUS - 0.08 - r * 0.88 + tWall * 0.05;
            if (dist > innerWallR && dist > 0.0001) {
              p.pos.x = POOL_CENTER_X + nxH * innerWallR;
              p.pos.z = POOL_CENTER_Z + nzH * innerWallR;
              if (isResponseIter) {
                const vn = p.vel.x * nxH + p.vel.z * nzH;
                if (vn > 0) {
                  const e = vn < 0.7 ? 0 : 0.42;
                  p.vel.x -= (1 + e) * vn * nxH;
                  p.vel.z -= (1 + e) * vn * nzH;
                  p.vel.x *= 0.86;
                  p.vel.z *= 0.86;
                  if (vn > 1.1) {
                    p.squash = -Math.min(0.24, vn * 0.028);
                    p.wobbleBoost = Math.max(p.wobbleBoost, 0.62);
                    p.angVel.y += (Math.random() - 0.5) * 1.2;
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  private onPoolFloorImpact(
    p: ActiveJelly,
    poolBodies: ActiveJelly[],
    impactVy: number,
    r: number,
    skipBounceReflect = false
  ): void {
    const absVy = Math.abs(impactVy);
    if (!p.groundBounced && absVy > 0.9) {
      p.groundBounced = true;
      sound.playPlop(0.92 + Math.random() * 0.2);

      // Playful soft thump ripples through nearby resting jellies when a scored jelly lands hard
      if (absVy > 3.2) {
        const kick = Math.min(0.7, (absVy - 3.0) * 0.14);
        for (let k = 0; k < poolBodies.length; k++) {
          const n = poolBodies[k];
          if (n === p) continue;
          const ddx = n.pos.x - p.pos.x;
          const ddz = n.pos.z - p.pos.z;
          const d = Math.hypot(ddx, ddz);
          if (d < 1.5 && d > 0.01) {
            const falloff = 1 - d / 1.5;
            if (n.pos.y <= POOL_FLOOR_Y + r * 1.15) {
              n.vel.y = Math.max(n.vel.y, kick * falloff);
            }
            n.vel.x += (ddx / d) * kick * 0.55 * falloff;
            n.vel.z += (ddz / d) * kick * 0.55 * falloff;
            n.wobbleBoost = Math.max(n.wobbleBoost, 0.65 * falloff);
            n.squash = Math.min(n.squash, -0.14 * falloff);
          }
        }
      }
    } else if (absVy > 1.8) {
      sound.playBounce(Math.min(0.75, absVy / 10) * 0.6);
    }

    if (absVy > 0.85) {
      p.squash = -Math.min(0.36, absVy * 0.038);
      p.wobbleBoost = Math.max(p.wobbleBoost, Math.min(1.0, absVy * 0.12));
    }

    if (!skipBounceReflect) {
      // Dynamic restitution: crisp rubbery bounce on hard drop, clean zero-jitter settle below 0.9 m/s
      const e = absVy < 0.9 ? 0 : p.shape === 'circle' ? 0.44 : 0.36;
      p.vel.y = absVy * e;
    }
  }

  private spawnWindWisps(origin: THREE.Vector3, dir: THREE.Vector3): void {
    const color = this.theme === 'light' ? 0x62b9d1 : 0x7be8ff;
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: this.theme === 'light' ? 0.46 : 0.36,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.windWispGeo, mat);
      const baseScaleX = 0.7 + Math.random() * 0.9;
      mesh.scale.set(baseScaleX, 1, 1);
      const behindSign = dir.x >= 0 ? -1 : 1;
      mesh.position.set(
        origin.x + behindSign * 0.5 + (Math.random() - 0.5) * 0.9,
        Math.max(0.25, origin.y + (Math.random() - 0.5) * 0.7),
        origin.z + (Math.random() - 0.5) * 0.7
      );
      // Orient ribbon streak along wind direction
      mesh.quaternion.setFromUnitVectors(this.unitX, dir);
      this.scene.add(mesh);

      this.windWisps.push({
        mesh,
        vel: dir.clone().multiplyScalar(5.5 + Math.random() * 4.5),
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        baseScaleX,
      });
    }
  }

  private enterWindBlowAway(p: ActiveJelly): void {
    p.state = 'wind';
    p.windTime = 0;
    p.windSpeed = Math.max(1.2, Math.abs(p.vel.x) * 0.5);
    // Blow away outward from the hoop: right-side misses blow right, left-side misses blow left
    const windSide = p.pos.x >= HOOP_POS.x ? 1.0 : -1.0;
    const liftY = 0.16 + Math.random() * 0.22;
    const depthZ = -0.18 + (Math.random() - 0.5) * 0.26;
    p.windDir.set(windSide, liftY, depthZ).normalize();
    p.angVel.set(
      (Math.random() - 0.5) * 3.5,
      (Math.random() - 0.5) * 4.0,
      -windSide * (3.5 + Math.random() * 2.5)
    );
    p.wobbleBoost = Math.max(p.wobbleBoost, 0.45);
    this.spawnWindWisps(p.pos, p.windDir);
  }

  private animate = (now: number): void => {
    if (this.disposed || this.paused) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    this.stepPhysics(dt);
    this.hoop.update(dt);

    for (let i = this.jellies.length - 1; i >= 0; i--) {
      const p = this.jellies[i];
      p.wobbleBoost = Math.max(0, p.wobbleBoost - dt * 1.45);
      p.visual.updateJiggle(this.elapsed, p.wobbleBoost);

      if (p.state === 'pool') {
        p.poolTime += dt;

        // Smoothly settle scale to fit comfortably inside the empty basin (or shrink away if retiring)
        const targetPoolScale = p.poolRetiring ? 0 : POOL_JELLY_SCALE;
        p.poolScale += (targetPoolScale - p.poolScale) * Math.min(1, dt * (p.poolRetiring ? 6.5 : 8.5));

        // Shape-aware calm resting pose: squares/triangles settle upright on their flat base, circles tilt softly toward viewer
        if (p.vel.lengthSq() < 0.08) {
          const restX = p.shape === 'circle' ? 0.22 : 0.14;
          p.visual.bodyGroup.rotation.x += (restX - p.visual.bodyGroup.rotation.x) * Math.min(1, dt * 4.5);
          p.visual.bodyGroup.rotation.z += (0 - p.visual.bodyGroup.rotation.z) * Math.min(1, dt * 4.5);
          p.angVel.multiplyScalar(Math.pow(0.08, dt));
        }

        const k = 140;
        const damp = 8.4;
        p.squashVel += (-k * p.squash - damp * p.squashVel) * dt;
        p.squash += p.squashVel * dt;

        const baseScale = Math.max(0.01, p.poolScale);
        const sy = Math.max(0.01, (1 + p.squash) * baseScale);
        const sxz = Math.max(0.01, (1 - p.squash * 0.5) * baseScale);
        p.visual.root.scale.set(sxz, sy, sxz);
        p.visual.root.position.copy(p.pos);

        const heightAboveFloor = Math.max(0, p.pos.y - POOL_FLOOR_Y - JELLY_RADIUS * baseScale * 0.85);
        const shadowFactor = THREE.MathUtils.clamp(1 - heightAboveFloor * 0.55, 0.25, 1.0);
        p.visual.shadowMesh.position.set(p.pos.x, POOL_FLOOR_Y + 0.012, p.pos.z);
        p.visual.shadowMesh.scale.setScalar(baseScale * 1.02 * shadowFactor);
        (p.visual.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.36 * shadowFactor * (p.poolRetiring ? baseScale : 1);

        if (p.poolRetiring && p.poolScale <= 0.04) {
          this.removeJellyAt(i);
        }
        continue;
      }

      if (p.state === 'wind') {
        p.windTime += dt;
        // Smooth gust acceleration lifting and sweeping the jelly sideways away
        p.windSpeed = Math.min(12.2, p.windSpeed + 7.2 * dt);
        p.vel.copy(p.windDir).multiplyScalar(p.windSpeed);
        p.pos.addScaledVector(p.vel, dt);
        // Playful airy flutter on Y (no violent pole collisions during fade-out wind drift)
        p.pos.y += Math.sin(p.windTime * 6.5 + p.windSeed) * 0.42 * dt;
        p.pos.y = Math.max(JELLY_RADIUS * 0.85, p.pos.y);

        p.visual.bodyGroup.rotation.x += p.angVel.x * dt;
        p.visual.bodyGroup.rotation.y += p.angVel.y * dt;
        p.visual.bodyGroup.rotation.z += p.angVel.z * dt;
        p.wobbleBoost = Math.max(p.wobbleBoost, 0.2);

        // Occasional extra wind wisp mid-flight
        if (p.windTime > 0.32 && p.windTime - dt <= 0.32) {
          this.spawnWindWisps(p.pos, p.windDir);
        }

        const fadeOut =
          p.windTime > 1.25
            ? THREE.MathUtils.clamp(1 - (p.windTime - 1.25) / 0.85, 0, 1)
            : 1.0;

        // Slight aerodynamic stretch along horizontal wind gust
        p.visual.root.position.copy(p.pos);
        p.visual.root.scale.set(1.08 * fadeOut, 0.94 * fadeOut, 0.98 * fadeOut);

        const heightFactor = THREE.MathUtils.clamp(1 - p.pos.y * 0.14, 0.1, 1.0) * fadeOut;
        p.visual.shadowMesh.position.set(p.pos.x, 0.012, p.pos.z);
        (p.visual.shadowMesh.material as THREE.MeshBasicMaterial).opacity = heightFactor * 0.55;

        if (p.windTime >= 2.1 || Math.abs(p.pos.x) > 14.5 || p.pos.length() > 22) {
          if (!p.scored && p.taskId) {
            // Uncompleted task jelly gently floats back up onto the dock ready for another throw
            p.state = 'dock';
            p.pos.copy(p.dockPos).setY(-0.5);
            p.vel.set(0, 0, 0);
            p.angVel.set(0, 0, 0);
            p.lifeAfterSettle = 0;
            p.groundBounced = false;
            p.groundTime = 0;
            p.windTime = 0;
            p.windSpeed = 0;
            p.rimHit = false;
            p.backboardHit = false;
            p.poolScale = 1;
            p.poolRetiring = false;
            this.layoutDockJellies();
          } else {
            this.removeJellyAt(i);
          }
        }
        continue;
      }

      if (p.groundBounced && (p.state === 'flying' || p.state === 'settling')) {
        p.groundTime += dt;
        const wait = p.scored ? 0.4 : 0.62;
        if (p.groundTime > wait || (p.state === 'settling' && p.groundTime > 0.25)) {
          this.enterWindBlowAway(p);
          continue;
        }
      }

      if (p.state === 'dock') {
        const hoverY = Math.sin(this.elapsed * 2.4 + p.bobSeed) * 0.08;
        p.pos.x += (p.dockPos.x - p.pos.x) * Math.min(1, dt * 8);
        p.pos.y += (p.dockPos.y + hoverY - p.pos.y) * Math.min(1, dt * 8);
        p.pos.z += (p.dockPos.z - p.pos.z) * Math.min(1, dt * 8);

        p.visual.bodyGroup.rotation.x += (0 - p.visual.bodyGroup.rotation.x) * dt * 6;
        p.visual.bodyGroup.rotation.y +=
          (Math.sin(this.elapsed * 1.1 + p.bobSeed) * 0.18 - p.visual.bodyGroup.rotation.y) * dt * 6;
        p.visual.bodyGroup.rotation.z +=
          (Math.cos(this.elapsed * 1.4 + p.bobSeed) * 0.06 - p.visual.bodyGroup.rotation.z) * dt * 6;

        const isHighlighted =
          this.hoveredJellyId === p.id ||
          (this.selectedTaskId !== null && p.taskId === this.selectedTaskId);
        const targetScale = isHighlighted ? 1.18 : 1.0;
        p.hoverScale += (targetScale - p.hoverScale) * Math.min(1, dt * 11);
        p.visual.uniforms.uHighlight.value +=
          ((isHighlighted ? 1.0 : 0.0) - p.visual.uniforms.uHighlight.value) * Math.min(1, dt * 10);
      } else if (p.state === 'dragging') {
        p.hoverScale += (1.13 - p.hoverScale) * Math.min(1, dt * 12);
        p.visual.uniforms.uHighlight.value = 0.9;
        p.visual.bodyGroup.rotation.x += (-0.18 - p.visual.bodyGroup.rotation.x) * dt * 10;
      } else {
        p.hoverScale += (1.0 - p.hoverScale) * Math.min(1, dt * 10);
        p.visual.uniforms.uHighlight.value *= 0.9;
      }

      // Livelier springy gelatin squash & stretch!
      const k = 155;
      const damp = 8.2;
      p.squashVel += (-k * p.squash - damp * p.squashVel) * dt;
      p.squash += p.squashVel * dt;

      const scaleBase = p.scored ? p.poolScale : p.hoverScale;
      const sy = Math.max(0.55, (1 + p.squash) * scaleBase);
      const sxz = Math.max(0.55, (1 - p.squash * 0.56) * scaleBase);
      p.visual.root.scale.set(sxz, sy, sxz);
      p.visual.root.position.copy(p.pos);

      const heightFactor = THREE.MathUtils.clamp(1 - p.pos.y * 0.14, 0.3, 1.0);
      p.visual.shadowMesh.position.set(p.pos.x, 0.012, p.pos.z);
      p.visual.shadowMesh.scale.setScalar(heightFactor * 1.18);
      (p.visual.shadowMesh.material as THREE.MeshBasicMaterial).opacity = heightFactor * 0.78;

      if (p.state === 'settling') {
        p.lifeAfterSettle += dt;
        if (p.lifeAfterSettle > 0.25) {
          this.enterWindBlowAway(p);
          continue;
        }
      } else if (p.pos.y < -4 || p.pos.length() > 30) {
        if (!p.scored && p.taskId) {
          p.state = 'dock';
          p.pos.copy(p.dockPos).setY(-0.4);
          p.vel.set(0, 0, 0);
          p.groundBounced = false;
          p.groundTime = 0;
        } else {
          this.removeJellyAt(i);
        }
      }
    }

    // Update subtle wind ribbon wisps
    for (let i = this.windWisps.length - 1; i >= 0; i--) {
      const w = this.windWisps[i];
      w.life += dt;
      if (w.life >= w.maxLife) {
        this.scene.remove(w.mesh);
        (w.mesh.material as THREE.Material).dispose();
        this.windWisps.splice(i, 1);
        continue;
      }
      w.mesh.position.addScaledVector(w.vel, dt);
      const t = w.life / w.maxLife;
      const env = Math.sin(t * Math.PI);
      w.mesh.scale.x = w.baseScaleX * (0.6 + env * 1.15);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = env * (this.theme === 'light' ? 0.42 : 0.34);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vel.y += -11.5 * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      pt.mesh.rotation.x += pt.angVel.x * dt;
      pt.mesh.rotation.y += pt.angVel.y * dt;
      pt.mesh.rotation.z += pt.angVel.z * dt;
      const remain = 1 - pt.life / pt.maxLife;
      pt.mesh.scale.setScalar(remain * 1.05);
    }

    const camLerp = Math.min(1, dt * 6.5);
    this.panelOffsetCurrent += (this.panelOffsetTarget - this.panelOffsetCurrent) * camLerp;
    this.camYCurrent += (this.camYTarget - this.camYCurrent) * camLerp;
    this.camZCurrent += (this.camZTarget - this.camZCurrent) * camLerp;
    this.lookYCurrent += (this.lookYTarget - this.lookYCurrent) * camLerp;
    this.camShake *= Math.pow(0.01, dt);
    const sx = (Math.random() - 0.5) * this.camShake;
    const sy = (Math.random() - 0.5) * this.camShake;

    this.camera.position.x = this.panelOffsetCurrent + this.mouseParallax.x * 0.4 + sx;
    this.camera.position.y = this.camYCurrent + this.mouseParallax.y * 0.22 + sy;
    this.camera.position.z = this.camZCurrent;
    this.camera.lookAt(this.panelOffsetCurrent * 0.72, this.lookYCurrent, -1.9);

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

    this.jellies.forEach((p) => p.visual.dispose());
    this.particles.forEach((pt) => {
      this.scene.remove(pt.mesh);
    });
    this.particles = [];
    this.burstMatCache.forEach((m) => m.dispose());
    this.burstMatCache.clear();
    this.arcDots.forEach((d) => (d.material as THREE.Material).dispose());
    this.arcOutlines.forEach((d) => (d.material as THREE.Material).dispose());
    if (this.arcDots.length > 0) this.arcDots[0].geometry.dispose();
    if (this.arcOutlines.length > 0) this.arcOutlines[0].geometry.dispose();
    if (this.arcReticle) {
      this.arcReticle.geometry.dispose();
      (this.arcReticle.material as THREE.Material).dispose();
    }
    if (this.arcReticleOutline) {
      this.arcReticleOutline.geometry.dispose();
      (this.arcReticleOutline.material as THREE.Material).dispose();
    }
    this.windWisps.forEach((w) => {
      this.scene.remove(w.mesh);
      (w.mesh.material as THREE.Material).dispose();
    });
    this.windWisps = [];
    this.windWispGeo.dispose();
    if (this.shadowFloor) {
      this.shadowFloor.geometry.dispose();
      this.shadowFloorMat.dispose();
    }
    if (this.aeroEnvHandle) this.aeroEnvHandle.dispose();
    this.hoop.dispose();
    this.pool.dispose();
    this.particleGeos.forEach((g) => g.dispose());
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
