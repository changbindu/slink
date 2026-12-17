import * as THREE from 'three';

/**
 * Procedural rattlesnake textures: charcoal scales with golden diamond
 * banding (body) and gold-flecked dark scales (head).
 */

const SCALE_STEP = 96; // px per scale row

function paintScales(
  g: CanvasRenderingContext2D,
  size: number,
  opts: { goldChance: number; dark: string; light: string; gold: string },
): void {
  const step = SCALE_STEP;
  for (let row = 0; row * step * 0.5 < size + step; row++) {
    const y = row * step * 0.5;
    const offset = (row % 2) * (step / 2);
    for (let col = -1; col * step < size + step; col++) {
      const x = col * step + offset;
      const w = step * 0.92;
      const h = step * 0.85;
      const isGold = Math.random() < opts.goldChance;
      const base = isGold ? opts.gold : opts.dark;
      const grad = g.createLinearGradient(x, y - h / 2, x, y + h / 2);
      grad.addColorStop(0, opts.light);
      grad.addColorStop(0.45, base);
      grad.addColorStop(1, '#0a0908');
      g.fillStyle = grad;
      g.beginPath();
      // Rounded "cut" scale shape (front edge rounded, rear edge tapering).
      g.moveTo(x, y - h / 2);
      g.bezierCurveTo(x + w * 0.6, y - h / 2, x + w * 0.6, y + h * 0.3, x, y + h / 2);
      g.bezierCurveTo(x - w * 0.6, y + h * 0.3, x - w * 0.6, y - h / 2, x, y - h / 2);
      g.fill();
      // Specular kiss on the top edge.
      g.strokeStyle = 'rgba(255, 240, 200, 0.10)';
      g.lineWidth = 2;
      g.stroke();
    }
  }
}

/** Body: charcoal scales + golden diamond bands along the length (v axis). */
function makeBodyTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;

  g.fillStyle = '#181512';
  g.fillRect(0, 0, size, size);

  // Golden diamond bands: wide gold diamonds across u, spaced along v.
  const bands = 5;
  const bandH = size / bands;
  for (let b = 0; b < bands; b++) {
    const cy = b * bandH + bandH * 0.5;
    const w = size * (0.42 + Math.random() * 0.12);
    const h = bandH * 0.62;
    const grad = g.createRadialGradient(size / 2, cy, 10, size / 2, cy, h);
    grad.addColorStop(0, '#f4d47c');
    grad.addColorStop(0.55, '#cf9d42');
    grad.addColorStop(1, 'rgba(70, 52, 24, 0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(size / 2, cy - h); // diamond (wraps imperfectly; scales overlay hides it)
    g.lineTo(size / 2 + w / 2, cy);
    g.lineTo(size / 2, cy + h);
    g.lineTo(size / 2 - w / 2, cy);
    g.closePath();
    g.fill();
    // Dark chevron edging.
    g.strokeStyle = 'rgba(12, 10, 8, 0.8)';
    g.lineWidth = 14;
    g.stroke();
  }

  // Charcoal scales on top of everything.
  paintScales(g, size, { goldChance: 0.18, dark: '#2a251f', light: '#575043', gold: '#c19a4a' });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Head: dark scales with scattered gold flecks. */
function makeHeadTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#1b1815';
  g.fillRect(0, 0, size, size);
  paintScales(g, size, { goldChance: 0.16, dark: '#2a241c', light: '#554b3a', gold: '#d8b258' });
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class MaterialFactory {
  readonly bodyMaterial: THREE.MeshPhysicalMaterial;
  readonly headMaterial: THREE.MeshPhysicalMaterial;
  readonly jawMaterial: THREE.MeshPhysicalMaterial;
  readonly eyeMaterial: THREE.MeshPhysicalMaterial;
  readonly glintMaterial: THREE.MeshBasicMaterial;
  readonly tongueMaterial: THREE.MeshStandardMaterial;
  readonly pupilMaterial: THREE.MeshBasicMaterial;

  private bodyTex: THREE.CanvasTexture;
  private headTex: THREE.CanvasTexture;

  constructor() {
    this.bodyTex = makeBodyTexture();
    this.bodyTex.repeat.set(1.2, 5.0);

    this.headTex = makeHeadTexture();
    this.headTex.repeat.set(1.6, 1.6);

    // Dry, lacquered scale look: low diffuse roughness, strong clearcoat,
    // moderately strong reflections — matching the macro reference.
    this.bodyMaterial = new THREE.MeshPhysicalMaterial({
      map: this.bodyTex,
      color: 0xffffff,
      roughness: 0.38,
      metalness: 0.05,
      clearcoat: 0.7,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.5,
      specularIntensity: 0.8,
    });

    this.headMaterial = new THREE.MeshPhysicalMaterial({
      map: this.headTex,
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.7,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.5,
      specularIntensity: 0.75,
    });

    this.jawMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xcbb89a, // pale labial scales
      roughness: 0.42,
      metalness: 0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.3,
      envMapIntensity: 0.5,
    });

    // Glowing amber eye (emissive so the bloom pass makes it burn).
    this.eyeMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x2a1503,
      emissive: 0xff9a1e,
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });

    // Vertical slit pupil, slightly emissive edge.
    this.pupilMaterial = new THREE.MeshBasicMaterial({ color: 0x050302 });

    this.glintMaterial = new THREE.MeshBasicMaterial({ color: 0xffe9c4 });

    this.tongueMaterial = new THREE.MeshStandardMaterial({
      color: 0x8a2430,
      roughness: 0.45,
      metalness: 0,
    });
  }

  dispose(): void {
    this.bodyTex.dispose();
    this.headTex.dispose();
    this.bodyMaterial.dispose();
    this.headMaterial.dispose();
    this.jawMaterial.dispose();
    this.eyeMaterial.dispose();
    this.glintMaterial.dispose();
    this.pupilMaterial.dispose();
    this.tongueMaterial.dispose();
  }
}
