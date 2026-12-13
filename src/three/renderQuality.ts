export type RenderQualityMode = 'performance' | 'high' | 'ultra';

export interface WebGLCapabilitiesReport {
  supported: boolean;
  webgl2: boolean;
  maxTextureSize: number;
  softwareRenderer: boolean;
  recommendedMode: RenderQualityMode;
}

export interface QualityProfile {
  mode: RenderQualityMode;
  label: string;
  dprRange: [number, number];
  antialias: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  contactShadows: boolean;
  contactShadowResolution: 128 | 256 | 512;
  envResolution: 64 | 128 | 256;
  envMapIntensity: number;
  tireRadialSegments: number;
  treadLugCount: number;
  bevelSegments: number;
  wireTubularSegments: number;
  wireRadialSegments: number;
  enableFinePassives: boolean;
}

export const QUALITY_STORAGE_KEY = 'rc_render_quality';

export const QUALITY_PROFILES: Record<RenderQualityMode, QualityProfile> = {
  performance: {
    mode: 'performance',
    label: 'PERF',
    dprRange: [1, 1.25],
    antialias: false,
    shadowMapSize: 512,
    contactShadows: false,
    contactShadowResolution: 128,
    envResolution: 64,
    envMapIntensity: 0.35,
    tireRadialSegments: 24,
    treadLugCount: 16,
    bevelSegments: 1,
    wireTubularSegments: 12,
    wireRadialSegments: 5,
    enableFinePassives: false,
  },
  high: {
    mode: 'high',
    label: 'HIGH',
    dprRange: [1, 1.75],
    antialias: true,
    shadowMapSize: 1024,
    contactShadows: true,
    contactShadowResolution: 256,
    envResolution: 128,
    envMapIntensity: 0.72,
    tireRadialSegments: 36,
    treadLugCount: 20,
    bevelSegments: 2,
    wireTubularSegments: 20,
    wireRadialSegments: 8,
    enableFinePassives: true,
  },
  ultra: {
    mode: 'ultra',
    label: 'ULTRA',
    dprRange: [1, 2],
    antialias: true,
    shadowMapSize: 2048,
    contactShadows: true,
    contactShadowResolution: 512,
    envResolution: 256,
    envMapIntensity: 1.0,
    tireRadialSegments: 48,
    treadLugCount: 24,
    bevelSegments: 3,
    wireTubularSegments: 28,
    wireRadialSegments: 10,
    enableFinePassives: true,
  },
};

export function isValidRenderQuality(value: unknown): value is RenderQualityMode {
  return value === 'performance' || value === 'high' || value === 'ultra';
}

export function getStoredRenderQuality(
  fallback: RenderQualityMode = 'high',
  storage?: Pick<Storage, 'getItem'> | null,
): RenderQualityMode {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    const raw = store?.getItem(QUALITY_STORAGE_KEY);
    return isValidRenderQuality(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
}

export function persistRenderQuality(
  mode: RenderQualityMode,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    store?.setItem(QUALITY_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors cleanly
  }
}

/**
 * Inspects browser WebGL context capabilities safely without triggering console errors.
 */
export function detectWebGLCapabilities(): WebGLCapabilitiesReport {
  if (typeof document === 'undefined') {
    return {
      supported: false,
      webgl2: false,
      maxTextureSize: 0,
      softwareRenderer: false,
      recommendedMode: 'performance',
    };
  }

  try {
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    const gl =
      gl2 ??
      ((canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null);

    if (!gl) {
      return {
        supported: false,
        webgl2: false,
        maxTextureSize: 0,
        softwareRenderer: false,
        recommendedMode: 'performance',
      };
    }

    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
    let rendererStr = '';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '');
    }
    const softwareRenderer = /swiftshader|llvmpipe|software/i.test(rendererStr);

    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();

    const recommendedMode: RenderQualityMode =
      softwareRenderer || !gl2 || maxTextureSize < 2048 ? 'performance' : 'high';

    return {
      supported: true,
      webgl2: Boolean(gl2),
      maxTextureSize,
      softwareRenderer,
      recommendedMode,
    };
  } catch {
    return {
      supported: false,
      webgl2: false,
      maxTextureSize: 0,
      softwareRenderer: false,
      recommendedMode: 'performance',
    };
  }
}

/**
 * Clamps shadow-map resolution and DPR cleanly against reported WebGL limits.
 */
export function resolveQualityProfile(
  mode: RenderQualityMode,
  capabilities: WebGLCapabilitiesReport,
): QualityProfile {
  const base = QUALITY_PROFILES[mode];
  const nativeDpr =
    typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
      ? window.devicePixelRatio
      : 1;

  const clampedMaxDpr = Math.max(1, Math.min(base.dprRange[1], Math.max(1, nativeDpr)));
  const safeShadowMax =
    capabilities.maxTextureSize > 0
      ? (Math.min(base.shadowMapSize, capabilities.maxTextureSize) as 512 | 1024 | 2048)
      : base.shadowMapSize;

  return {
    ...base,
    dprRange: [1, clampedMaxDpr],
    shadowMapSize: safeShadowMax,
  };
}
