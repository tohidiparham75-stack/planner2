import * as THREE from 'three';
import { ThemeMode } from '../types';

/**
 * Generates a clean, empty-space oceanic studio environment (dark blue, light blue,
 * and greenish-blue teal spectrum) with NO clouds and NO ground/hills.
 * The PMREM reflection map provides crisp glossy softbox highlights so jelly objects
 * shimmer with vivid, dynamic iridescent color reflections.
 */
export function createAeroEnvTexture(
  renderer: THREE.WebGLRenderer,
  theme: ThemeMode
): { envMap: THREE.Texture; bgTexture: THREE.CanvasTexture; dispose: () => void } {
  // 1) Crisp Equirectangular studio softbox reflection map for PMREM
  const envCanvas = document.createElement('canvas');
  envCanvas.width = 256;
  envCanvas.height = 128;
  const ectx = envCanvas.getContext('2d')!;
  ectx.scale(0.5, 0.5);

  if (theme === 'light') {
    const grad = ectx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#f4f9fc');
    grad.addColorStop(0.32, '#e3f1f7');
    grad.addColorStop(0.58, '#ffffff');
    grad.addColorStop(0.84, '#d8ebf2');
    grad.addColorStop(1.0, '#bfd9e3');
    ectx.fillStyle = grad;
    ectx.fillRect(0, 0, 512, 256);

    const drawSoftbox = (x: number, y: number, rx: number, ry: number, color: string) => {
      ectx.save();
      ectx.translate(x, y);
      ectx.scale(rx, ry);
      const rg = ectx.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, color);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ectx.fillStyle = rg;
      ectx.beginPath();
      ectx.arc(0, 0, 1, 0, Math.PI * 2);
      ectx.fill();
      ectx.restore();
    };
    drawSoftbox(140, 58, 95, 32, 'rgba(255, 255, 255, 0.96)');
    drawSoftbox(370, 54, 115, 34, 'rgba(248, 253, 255, 0.95)');
    drawSoftbox(255, 108, 90, 28, 'rgba(220, 244, 248, 0.72)');
    drawSoftbox(68, 128, 70, 24, 'rgba(218, 238, 248, 0.65)');
    drawSoftbox(450, 128, 70, 24, 'rgba(212, 240, 242, 0.6)');
    drawSoftbox(320, 36, 30, 30, 'rgba(255, 255, 255, 1.0)');
  } else if (theme === 'sunset') {
    const grad = ectx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#5a315d');
    grad.addColorStop(0.3, '#b85c75');
    grad.addColorStop(0.58, '#f7b28d');
    grad.addColorStop(0.84, '#ffe1b5');
    grad.addColorStop(1.0, '#8a4c6e');
    ectx.fillStyle = grad;
    ectx.fillRect(0, 0, 512, 256);

    const drawWarm = (x: number, y: number, rx: number, ry: number, color: string) => {
      ectx.save();
      ectx.translate(x, y);
      ectx.scale(rx, ry);
      const rg = ectx.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, color);
      rg.addColorStop(1, 'rgba(255,220,190,0)');
      ectx.fillStyle = rg;
      ectx.beginPath();
      ectx.arc(0, 0, 1, 0, Math.PI * 2);
      ectx.fill();
      ectx.restore();
    };
    drawWarm(150, 62, 110, 34, 'rgba(255, 240, 214, 0.92)');
    drawWarm(370, 58, 120, 34, 'rgba(255, 214, 186, 0.88)');
    drawWarm(255, 115, 95, 28, 'rgba(255, 168, 148, 0.65)');
  } else if (theme === 'forest') {
    const grad = ectx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#d6f0e0');
    grad.addColorStop(0.32, '#eaf7ef');
    grad.addColorStop(0.58, '#f6fbf7');
    grad.addColorStop(0.84, '#b8dfc6');
    grad.addColorStop(1.0, '#7eb899');
    ectx.fillStyle = grad;
    ectx.fillRect(0, 0, 512, 256);

    const drawLeaf = (x: number, y: number, rx: number, ry: number, color: string) => {
      ectx.save();
      ectx.translate(x, y);
      ectx.scale(rx, ry);
      const rg = ectx.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, color);
      rg.addColorStop(1, 'rgba(235,250,240,0)');
      ectx.fillStyle = rg;
      ectx.beginPath();
      ectx.arc(0, 0, 1, 0, Math.PI * 2);
      ectx.fill();
      ectx.restore();
    };
    drawLeaf(140, 58, 100, 32, 'rgba(255, 255, 250, 0.95)');
    drawLeaf(370, 54, 115, 34, 'rgba(236, 252, 240, 0.92)');
    drawLeaf(260, 110, 90, 28, 'rgba(170, 224, 192, 0.65)');
  } else {
    const grad = ectx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#030b1a');
    grad.addColorStop(0.32, '#071f3b');
    grad.addColorStop(0.55, '#0d365a');
    grad.addColorStop(0.78, '#07223e');
    grad.addColorStop(1.0, '#030d1d');
    ectx.fillStyle = grad;
    ectx.fillRect(0, 0, 512, 256);

    const drawGlow = (x: number, y: number, rx: number, ry: number, color: string) => {
      ectx.save();
      ectx.translate(x, y);
      ectx.scale(rx, ry);
      const rg = ectx.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, color);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ectx.fillStyle = rg;
      ectx.beginPath();
      ectx.arc(0, 0, 1, 0, Math.PI * 2);
      ectx.fill();
      ectx.restore();
    };
    drawGlow(140, 68, 125, 32, 'rgba(92, 206, 245, 0.82)');
    drawGlow(365, 58, 125, 30, 'rgba(54, 198, 210, 0.72)');
    drawGlow(260, 40, 86, 26, 'rgba(220, 245, 255, 0.82)');
    drawGlow(440, 126, 95, 24, 'rgba(42, 138, 212, 0.58)');
    drawGlow(75, 126, 85, 24, 'rgba(58, 174, 218, 0.54)');
  }

  const rawEnv = new THREE.CanvasTexture(envCanvas);
  rawEnv.mapping = THREE.EquirectangularReflectionMapping;
  rawEnv.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(rawEnv);
  rawEnv.dispose();
  pmrem.dispose();

  // 2) Pure empty-space backdrop for each of the 4 themes
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = 640;
  bgCanvas.height = 360;
  const ctx = bgCanvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);

  if (theme === 'light') {
    const base = ctx.createLinearGradient(0, 0, 1280, 720);
    base.addColorStop(0.0, '#ffffff');
    base.addColorStop(0.38, '#f5fbfe');
    base.addColorStop(0.72, '#e9f6fa');
    base.addColorStop(1.0, '#f2faf9');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1280, 720);

    // Bright airy white center lift with whisper-soft cool edges
    const glow = ctx.createRadialGradient(540, 300, 40, 560, 360, 780);
    glow.addColorStop(0.0, 'rgba(255, 255, 255, 0.94)');
    glow.addColorStop(0.55, 'rgba(242, 251, 255, 0.5)');
    glow.addColorStop(1.0, 'rgba(202, 232, 244, 0.28)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1280, 720);

    const tealDepth = ctx.createRadialGradient(1120, 620, 20, 1080, 600, 560);
    tealDepth.addColorStop(0.0, 'rgba(176, 234, 234, 0.22)');
    tealDepth.addColorStop(1.0, 'rgba(176, 234, 234, 0.0)');
    ctx.fillStyle = tealDepth;
    ctx.fillRect(0, 0, 1280, 720);
  } else if (theme === 'sunset') {
    const base = ctx.createLinearGradient(0, 0, 1280, 720);
    base.addColorStop(0.0, '#ffe8d6');
    base.addColorStop(0.36, '#ffc8b8');
    base.addColorStop(0.7, '#e89aa8');
    base.addColorStop(1.0, '#8e6b9c');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1280, 720);

    const sunGlow = ctx.createRadialGradient(480, 260, 40, 520, 310, 720);
    sunGlow.addColorStop(0.0, 'rgba(255, 244, 214, 0.85)');
    sunGlow.addColorStop(0.48, 'rgba(255, 190, 152, 0.35)');
    sunGlow.addColorStop(1.0, 'rgba(142, 86, 130, 0.16)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, 1280, 720);
  } else if (theme === 'forest') {
    const base = ctx.createLinearGradient(0, 0, 1280, 720);
    base.addColorStop(0.0, '#f4fbf6');
    base.addColorStop(0.38, '#e3f4e8');
    base.addColorStop(0.72, '#c8e8d3');
    base.addColorStop(1.0, '#b5dec6');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1280, 720);

    const mistGlow = ctx.createRadialGradient(540, 290, 40, 560, 340, 760);
    mistGlow.addColorStop(0.0, 'rgba(255, 255, 250, 0.88)');
    mistGlow.addColorStop(0.5, 'rgba(202, 238, 214, 0.36)');
    mistGlow.addColorStop(1.0, 'rgba(92, 168, 126, 0.2)');
    ctx.fillStyle = mistGlow;
    ctx.fillRect(0, 0, 1280, 720);
  } else {
    const base = ctx.createLinearGradient(0, 0, 1280, 720);
    base.addColorStop(0.0, '#030a18');
    base.addColorStop(0.38, '#061830');
    base.addColorStop(0.74, '#0a2848');
    base.addColorStop(1.0, '#0b3252');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1280, 720);

    // Subtle deep blue ambient glow so night space feels rich, not pitch black
    const centerGlow = ctx.createRadialGradient(540, 320, 30, 540, 340, 700);
    centerGlow.addColorStop(0.0, 'rgba(32, 108, 178, 0.32)');
    centerGlow.addColorStop(0.46, 'rgba(14, 52, 98, 0.18)');
    centerGlow.addColorStop(1.0, 'rgba(3, 10, 24, 0.0)');
    ctx.fillStyle = centerGlow;
    ctx.fillRect(0, 0, 1280, 720);

    const blueCorner = ctx.createRadialGradient(1100, 640, 20, 1060, 600, 560);
    blueCorner.addColorStop(0.0, 'rgba(18, 92, 148, 0.2)');
    blueCorner.addColorStop(1.0, 'rgba(18, 92, 148, 0.0)');
    ctx.fillStyle = blueCorner;
    ctx.fillRect(0, 0, 1280, 720);
  }

  const bgTexture = new THREE.CanvasTexture(bgCanvas);
  bgTexture.colorSpace = THREE.SRGBColorSpace;
  bgTexture.needsUpdate = true;

  return {
    envMap: rt.texture,
    bgTexture,
    dispose: () => {
      rt.dispose();
      bgTexture.dispose();
    },
  };
}
