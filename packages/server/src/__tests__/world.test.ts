import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_SEED, devToolsEnabled, worldSeed } from '../world';

// Identita ostrého světa a vývojové nástroje: v produkci (NODE_ENV=production) bez WORLD_SEED
// web ani worker nepoběží s veřejným vývojovým seedem; vývojové nástroje jsou v produkci vypnuté,
// jen e2e (produkční build) je zapne výslovně.

describe('worldSeed', () => {
  it('ve vývoji, v testech a při buildu bez WORLD_SEED výchozí vývojový', () => {
    expect(worldSeed({})).toBe(DEFAULT_WORLD_SEED);
    expect(worldSeed({ NODE_ENV: 'test' })).toBe(DEFAULT_WORLD_SEED);
    expect(worldSeed({ NODE_ENV: 'development' })).toBe(DEFAULT_WORLD_SEED);
    expect(worldSeed({ NODE_ENV: 'production', NEXT_PHASE: 'phase-production-build' })).toBe(
      DEFAULT_WORLD_SEED,
    );
  });

  it('v produkci bez WORLD_SEED srozumitelná chyba místo veřejného výchozího', () => {
    expect(() => worldSeed({ NODE_ENV: 'production' })).toThrow(/WORLD_SEED/);
    expect(() => worldSeed({ NODE_ENV: 'production', WORLD_SEED: ' ' })).toThrow(/WORLD_SEED/);
    expect(worldSeed({ NODE_ENV: 'production', WORLD_SEED: '123' })).toBe(123);
  });
});

describe('devToolsEnabled', () => {
  it('v produkci vypnuté, s výslovnou výjimkou pro e2e', () => {
    expect(devToolsEnabled({})).toBe(true);
    expect(devToolsEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(devToolsEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(devToolsEnabled({ NODE_ENV: 'production', BOHEMIA_DEV_TOOLS: 'true' })).toBe(false);
    expect(devToolsEnabled({ NODE_ENV: 'production', BOHEMIA_DEV_TOOLS: '1' })).toBe(true);
  });
});
