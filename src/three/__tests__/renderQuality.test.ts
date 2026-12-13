import { describe, expect, it } from 'vitest';
import {
  QUALITY_PROFILES,
  QUALITY_STORAGE_KEY,
  detectWebGLCapabilities,
  getStoredRenderQuality,
  persistRenderQuality,
  resolveQualityProfile,
} from '../renderQuality';
import {
  createBrushedMetalTexture,
  createEsp32S3PcbTexture,
  createL298NPcbTexture,
  createRubberGrainTexture,
} from '../roverTextures';

describe('Rendering quality profiles, GPU clamping & procedural PBR maps', () => {
  it('defines distinct PERF, HIGH, and ULTRA detail tiers', () => {
    expect(QUALITY_PROFILES.performance.shadowMapSize).toBeLessThan(
      QUALITY_PROFILES.high.shadowMapSize,
    );
    expect(QUALITY_PROFILES.high.shadowMapSize).toBeLessThan(QUALITY_PROFILES.ultra.shadowMapSize);

    expect(QUALITY_PROFILES.performance.treadLugCount).toBeLessThan(
      QUALITY_PROFILES.high.treadLugCount,
    );
    expect(QUALITY_PROFILES.high.treadLugCount).toBeLessThan(QUALITY_PROFILES.ultra.treadLugCount);
    expect(QUALITY_PROFILES.performance.contactShadows).toBe(false);
    expect(QUALITY_PROFILES.high.contactShadows).toBe(true);
    expect(QUALITY_PROFILES.ultra.dprRange[1]).toBeLessThanOrEqual(2);
  });

  it('clamps shadow-map resolution cleanly when GPU reports smaller MAX_TEXTURE_SIZE', () => {
    const restrictedCaps = {
      supported: true,
      webgl2: false,
      maxTextureSize: 1024,
      softwareRenderer: false,
      recommendedMode: 'performance' as const,
    };

    const ultraClamped = resolveQualityProfile('ultra', restrictedCaps);
    expect(ultraClamped.shadowMapSize).toBe(1024);
    expect(ultraClamped.dprRange[1]).toBeGreaterThanOrEqual(1);
    expect(ultraClamped.dprRange[1]).toBeLessThanOrEqual(2);
  });

  it('persists and restores render quality modes safely', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    expect(getStoredRenderQuality('high', storage)).toBe('high');
    persistRenderQuality('ultra', storage);
    expect(store.get(QUALITY_STORAGE_KEY)).toBe('ultra');
    expect(getStoredRenderQuality('high', storage)).toBe('ultra');
  });

  it('handles non-DOM WebGL detection and DataTexture generation without throwing', () => {
    const caps = detectWebGLCapabilities();
    expect(caps).toHaveProperty('supported');
    expect(caps).toHaveProperty('recommendedMode');

    const rubber = createRubberGrainTexture();
    const metal = createBrushedMetalTexture();
    expect(rubber.image.width).toBe(128);
    expect(metal.image.width).toBe(128);
    rubber.dispose();
    metal.dispose();

    // PCB CanvasTextures degrade gracefully to null when document is unavailable (Node test runtime)
    expect(createL298NPcbTexture()).toBeNull();
    expect(createEsp32S3PcbTexture()).toBeNull();
  });
});
