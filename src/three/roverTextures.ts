import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Generates an isotropic micro-grain DataTexture for matte molded EPDM rubber tyres.
 */
export function createRubberGrainTexture(): DataTexture {
  const width = 128;
  const height = 128;
  const data = new Uint8Array(width * height);
  const rand = createSeededRandom(4217);

  for (let i = 0; i < data.length; i += 1) {
    data[i] = Math.floor(95 + rand() * 110);
  }

  const tex = new DataTexture(data, width, height, RedFormat);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(5, 2);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a fine directional brushed-aluminum grain map for motor cans, shields, and brackets.
 */
export function createBrushedMetalTexture(): DataTexture {
  const width = 128;
  const height = 64;
  const data = new Uint8Array(width * height);
  const rand = createSeededRandom(9013);

  for (let y = 0; y < height; y += 1) {
    const streakBase = 115 + rand() * 68;
    for (let x = 0; x < width; x += 1) {
      const fine = (rand() - 0.5) * 32;
      data[y * width + x] = Math.max(0, Math.min(255, Math.round(streakBase + fine)));
    }
  }

  const tex = new DataTexture(data, width, height, RedFormat);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Subtle matte composite weave bump map for laser-cut composite/anodized chassis plates.
 */
export function createChassisCompositeTexture(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size);
  const rand = createSeededRandom(7331);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const tile = ((Math.floor(x / 4) + Math.floor(y / 4)) & 1) === 0 ? 152 : 112;
      const micro = (rand() - 0.5) * 18;
      data[y * size + x] = Math.max(0, Math.min(255, Math.round(tile + micro)));
    }
  }

  const tex = new DataTexture(data, size, size, RedFormat);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(8, 12);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural top-surface texture for the crimson L298N HW-095 PCB with silkscreen traces and labels.
 */
export function createL298NPcbTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#A4261E';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle copper ground pours beneath solder mask
  ctx.fillStyle = '#8F1E17';
  ctx.fillRect(42, 42, 428, 175);
  ctx.fillRect(42, 275, 428, 195);

  ctx.strokeStyle = 'rgba(245, 243, 236, 0.72)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 476, 476);

  const corners: Array<[number, number]> = [
    [32, 32],
    [480, 32],
    [32, 480],
    [480, 480],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#C9CED4';
    ctx.fill();
  }

  ctx.fillStyle = '#F5F3EC';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('L298N HW-095', 178, 52);

  ctx.font = 'bold 16px monospace';
  ctx.save();
  ctx.translate(22, 320);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('OUT1  OUT2', 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(496, 215);
  ctx.rotate(Math.PI / 2);
  ctx.fillText('OUT3  OUT4', 0, 0);
  ctx.restore();

  ctx.font = 'bold 15px monospace';
  ctx.fillText('+7.4V  GND  +5V', 178, 488);
  ctx.fillText('ENA IN1 IN2 IN3 IN4 ENB', 136, 94);

  ctx.strokeStyle = 'rgba(245, 243, 236, 0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i += 1) {
    ctx.strokeRect(95 + i * 28, 118, 18, 42);
    ctx.strokeRect(305 + i * 28, 118, 18, 42);
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural top-surface texture for the ESP32-S3 Mini controller PCB with pinout & RF zone markings.
 */
export function createEsp32S3PcbTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#1B2027';
  ctx.fillRect(0, 0, 256, 384);

  ctx.fillStyle = '#222830';
  ctx.fillRect(28, 62, 200, 290);

  ctx.strokeStyle = 'rgba(240, 240, 236, 0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(42, 12, 172, 46);

  ctx.strokeStyle = '#C8952F';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(64, 50);
  ctx.lineTo(64, 24);
  ctx.lineTo(92, 24);
  ctx.lineTo(92, 44);
  ctx.lineTo(120, 44);
  ctx.lineTo(120, 22);
  ctx.lineTo(148, 22);
  ctx.lineTo(148, 44);
  ctx.lineTo(176, 44);
  ctx.lineTo(176, 24);
  ctx.stroke();

  for (let i = 0; i < 11; i += 1) {
    const py = 74 + i * 26;
    for (const px of [24, 232]) {
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#C99632';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#14171A';
      ctx.fill();
    }
  }

  ctx.fillStyle = '#E8EAE6';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('ESP32-S3', 90, 236);
  ctx.font = 'bold 11px monospace';
  ctx.fillText('RST', 64, 304);
  ctx.fillText('BOOT', 160, 304);
  ctx.fillText('USB-C', 108, 368);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
