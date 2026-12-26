import * as THREE from 'three';
import { ThemeMode } from '../types';
import { HOOP_POS } from './hoop';

// Larger empty dry collection pool positioned directly beneath the hoop drop zone
export const POOL_CENTER_X = HOOP_POS.x;
export const POOL_CENTER_Z = HOOP_POS.z + 0.44; // -2.21; keeps ~0.06m gap in front of hoop base (-3.99)
export const POOL_OUTER_RADIUS = 1.72;
export const POOL_INNER_RADIUS = 1.54;
export const POOL_RIM_HEIGHT = 0.48;
export const POOL_FLOOR_Y = 0.075;

export class AeroPool {
  public readonly group = new THREE.Group();

  private rimMat: THREE.MeshPhysicalMaterial;
  private lipMat: THREE.MeshStandardMaterial;
  private floorMat: THREE.MeshStandardMaterial;
  private stepMat: THREE.MeshStandardMaterial;
  private floorTex: THREE.CanvasTexture;
  private disposableGeos: THREE.BufferGeometry[] = [];

  constructor(initialTheme: ThemeMode = 'light') {
    this.group.position.set(POOL_CENTER_X, 0, POOL_CENTER_Z);

    // Deeper rounded empty basin profile (outer beveled wall -> curved wide lip -> recessed dry inner wall -> solid dry floor)
    const wallPts = [
      new THREE.Vector2(0.0, 0.015),
      new THREE.Vector2(POOL_OUTER_RADIUS - 0.16, 0.015),
      new THREE.Vector2(POOL_OUTER_RADIUS - 0.02, 0.07),
      new THREE.Vector2(POOL_OUTER_RADIUS + 0.03, 0.25),
      new THREE.Vector2(POOL_OUTER_RADIUS + 0.01, POOL_RIM_HEIGHT - 0.05),
      new THREE.Vector2(POOL_OUTER_RADIUS - 0.04, POOL_RIM_HEIGHT + 0.02),
      new THREE.Vector2(POOL_INNER_RADIUS + 0.04, POOL_RIM_HEIGHT + 0.02),
      new THREE.Vector2(POOL_INNER_RADIUS, POOL_RIM_HEIGHT - 0.04),
      new THREE.Vector2(POOL_INNER_RADIUS - 0.04, 0.11),
      new THREE.Vector2(POOL_INNER_RADIUS - 0.12, POOL_FLOOR_Y),
      new THREE.Vector2(0.0, POOL_FLOOR_Y),
    ];
    const rimGeo = new THREE.LatheGeometry(wallPts, 56);
    this.disposableGeos.push(rimGeo);

    this.rimMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f9fc,
      roughness: 0.22,
      metalness: 0.06,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const rimMesh = new THREE.Mesh(rimGeo, this.rimMat);
    rimMesh.castShadow = true;
    rimMesh.receiveShadow = true;
    this.group.add(rimMesh);

    // Glossy metallic-accent decorative ring circling the upper outer edge
    const lipGeo = new THREE.TorusGeometry(
      (POOL_OUTER_RADIUS + POOL_INNER_RADIUS) * 0.5 + 0.055,
      0.028,
      12,
      56
    );
    lipGeo.rotateX(Math.PI / 2);
    this.disposableGeos.push(lipGeo);
    this.lipMat = new THREE.MeshStandardMaterial({
      color: 0x16c8d8,
      emissive: 0x0eaec2,
      emissiveIntensity: 0.18,
      roughness: 0.18,
      metalness: 0.72,
    });
    const lipMesh = new THREE.Mesh(lipGeo, this.lipMat);
    lipMesh.position.y = POOL_RIM_HEIGHT - 0.055;
    this.group.add(lipMesh);

    // Subtle recessed inner contour ring so the empty dry depth reads immediately
    const stepGeo = new THREE.TorusGeometry(POOL_INNER_RADIUS - 0.028, 0.014, 8, 52);
    stepGeo.rotateX(Math.PI / 2);
    this.disposableGeos.push(stepGeo);
    this.stepMat = new THREE.MeshStandardMaterial({
      color: 0xd0e4ee,
      roughness: 0.35,
      metalness: 0.12,
    });
    const stepMesh = new THREE.Mesh(stepGeo, this.stepMat);
    stepMesh.position.y = POOL_RIM_HEIGHT * 0.48;
    this.group.add(stepMesh);

    // Solid dry floor disc with subtle recessed radial shading & fine matte tile lines
    this.floorTex = this.createDryFloorTexture();
    const floorGeo = new THREE.CircleGeometry(POOL_INNER_RADIUS - 0.06, 52);
    floorGeo.rotateX(-Math.PI / 2);
    this.disposableGeos.push(floorGeo);
    this.floorMat = new THREE.MeshStandardMaterial({
      color: 0xe6f2f7,
      map: this.floorTex,
      roughness: 0.58,
      metalness: 0.02,
    });
    const floorMesh = new THREE.Mesh(floorGeo, this.floorMat);
    floorMesh.position.y = POOL_FLOOR_Y + 0.004;
    floorMesh.receiveShadow = true;
    this.group.add(floorMesh);

    this.setTheme(initialTheme);
  }

  private createDryFloorTexture(): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    // Soft ambient occlusion vignette around perimeter so the dry recessed basin reads clearly empty
    const rg = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.5);
    rg.addColorStop(0, '#ffffff');
    rg.addColorStop(0.76, '#eef4f7');
    rg.addColorStop(1, '#c5d6e0');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, size, size);

    // Subtle matte dry ceramic grid lines (zero water caustics!)
    ctx.strokeStyle = 'rgba(40, 75, 98, 0.09)';
    ctx.lineWidth = 1.5;
    const step = 32;
    for (let i = step; i < size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Gentle center target ring marking where hoop drops land
    ctx.strokeStyle = 'rgba(20, 140, 165, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(size / 2, size * 0.42, 28, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public setTheme(theme: ThemeMode): void {
    if (theme === 'light') {
      this.rimMat.color.setHex(0xf3f9fd);
      this.lipMat.color.setHex(0x16c8d8);
      this.lipMat.emissive.setHex(0x0eaec2);
      this.lipMat.emissiveIntensity = 0.18;
      this.stepMat.color.setHex(0xcbe0eb);
      this.floorMat.color.setHex(0xe5f0f6);
    } else if (theme === 'dark') {
      this.rimMat.color.setHex(0x163958);
      this.lipMat.color.setHex(0x32ece0);
      this.lipMat.emissive.setHex(0x1ed8cf);
      this.lipMat.emissiveIntensity = 0.45;
      this.stepMat.color.setHex(0x214f74);
      this.floorMat.color.setHex(0x0e2a44);
    } else if (theme === 'sunset') {
      this.rimMat.color.setHex(0xfff0ec);
      this.lipMat.color.setHex(0xff8e9c);
      this.lipMat.emissive.setHex(0xf0627d);
      this.lipMat.emissiveIntensity = 0.22;
      this.stepMat.color.setHex(0xe8c7cb);
      this.floorMat.color.setHex(0xf6e4e2);
    } else {
      this.rimMat.color.setHex(0xedf7f0);
      this.lipMat.color.setHex(0x24c794);
      this.lipMat.emissive.setHex(0x17a87b);
      this.lipMat.emissiveIntensity = 0.22;
      this.stepMat.color.setHex(0xc2decd);
      this.floorMat.color.setHex(0xe1f0e6);
    }
  }

  public dispose(): void {
    this.floorTex.dispose();
    this.rimMat.dispose();
    this.lipMat.dispose();
    this.stepMat.dispose();
    this.floorMat.dispose();
    this.disposableGeos.forEach((g) => g.dispose());
  }
}
